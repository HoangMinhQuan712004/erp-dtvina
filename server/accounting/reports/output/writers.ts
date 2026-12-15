import ExcelJS from 'exceljs';

import {
  BORDER,
  buildFrame,
  drawBottom,
  drawTop,
  FONT,
  type Frame,
} from './frame.js';
import {
  dayText,
  type OutCell,
  type OutColumn,
  type OutOptions,
  type OutRow,
  type OutSource,
} from './model.js';
import { linesIn, rowHeightFor } from './text-width.js';

/**
 * The files of the common report output, written the way ERPNext's `export_query` / `build_xlsx_data` write them
 * (frappe/desk/query_report.py):
 *
 * - the applied filters first (`label`, `value` per line, those with a value only) then an empty line, when "Include
 *   filters" is on and there are some;
 * - the title row of the visible columns (hidden ones only with "Include hidden columns");
 * - one line per row; a tree report indents its first column with "Include indentation"; a total line stays a line;
 * - Excel: numbers and dates are numbers and dates (a cell format shows them), CSV: dates as `dd/MM/yyyy` text, numbers as
 *   text with the chosen decimal separator, quoting as `csv.QUOTE_*`, a text that starts with `= + - @` gets a leading `'`.
 */

/**
 * Number formats: a figure is a real number, a negative one is red in brackets and a zero is left blank, as on the paper forms of a
 * Thông tư. The decimals belong to the figure, not the column (a whole amount has none, a rate keeps its own), so no cell ends in a
 * bare "." (`#,##0.##` writes "0." for a whole number).
 */
const fixed = (decimals: number): string => {
  const zeros = decimals ? `.${'0'.repeat(decimals)}` : '';
  return `#,##0${zeros};[Red](#,##0${zeros});`;
};
const PERCENT = '#,##0.00"%";[Red]-#,##0.00"%";';
const DATE = 'dd/mm/yyyy';

/** The format of one figure: no decimals for a whole number, otherwise its own decimals (at least two, at most six). */
export const figureFormat = (value: number): string => {
  if (Number.isInteger(value)) return fixed(0);
  const decimals = (String(value).split('.')[1] ?? '').replace(
    /e.*$/u,
    '',
  ).length;
  return fixed(Math.min(6, Math.max(2, decimals)));
};

/**
 * The format as the printing converter should read it. LibreOffice shows separators by the language of the converter's own
 * profile, so a Vietnamese PDF names the locale in the format (`[$-42A]` is vi-VN, on the first section; the others follow);
 * an Excel file keeps the plain format and shows the numbers as the person's own Excel does.
 */
const localized = (format: string, options: OutOptions): string =>
  options.format === 'pdf' && /^vi/iu.test(options.locale ?? '')
    ? `[$-42A]${format}`
    : format;

const visibleColumns = (
  source: OutSource,
  options: OutOptions,
): OutColumn[] => {
  const picked = options.pick;
  return source.columns.filter(
    (column) =>
      (options.includeHiddenColumns || !column.hidden) &&
      (picked
        ? picked.includes(column.key)
        : !(options.format === 'pdf' && column.printHidden)),
  );
};

const widthOf = (column: OutColumn): number =>
  column.width ??
  Math.min(
    Math.max(
      column.label.length + 4,
      column.type === 'text' ? 16 : column.type === 'date' ? 12 : 16,
    ),
    50,
  );

const dayDate = (text: string): Date | string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(text);
  return match
    ? new Date(
        Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
      )
    : text;
};

/** The first text column carries the indentation. */
const indentColumn = (columns: readonly OutColumn[]): string | undefined =>
  (
    columns.find((column) => column.tree) ??
    columns.find((column) => column.type === 'text')
  )?.key;

/** A sheet name Excel accepts: at most 31 characters, none of `[]:*?/\`. */
const sheetName = (title: string): string =>
  title
    .replace(/[[\]:*?/\\]/gu, ' ')
    .trim()
    .slice(0, 31) || 'Report';

const filtersOf = (options: OutOptions) =>
  options.includeFilters
    ? options.appliedFilters.filter((filter) => filter.value.trim() !== '')
    : [];

/** The page and the panes of the sheet: A4, one page wide, the header rows on every page, "1/4" in the foot, the panes frozen under the header. */
function pageOf(
  columns: readonly OutColumn[],
  options: OutOptions,
  frame: Frame,
  base: number,
) {
  return {
    views: [
      {
        state: 'frozen' as const,
        ySplit: base + frame.above,
        showGridLines: false,
      },
    ],
    pageSetup: {
      // A PDF takes the orientation the person chose; a file is laid out by its width.
      orientation:
        options.orientation ??
        (columns.length >= 7 ? ('landscape' as const) : ('portrait' as const)),
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      printTitlesRow: `${base + frame.repeatFrom}:${base + frame.repeatTo}`,
      margins: {
        left: 0.6,
        right: 0.4,
        top: 0.6,
        bottom: 0.8,
        header: 0.3,
        footer: 0.4,
      },
    },
    headerFooter: { oddFooter: '&R&P/&N' },
  };
}

const DATA_FONT = { name: FONT, size: 11 };

/**
 * One worksheet of the report on `sheet`, rows committed as they come. Returns the number of data lines written
 * (the frame is not counted). A streaming sheet takes its panes and page setup when it is added (`writeXlsx`); a sheet built in
 * memory takes them here.
 */
export async function writeSheet(
  sheet: ExcelJS.Worksheet,
  source: OutSource,
  options: OutOptions,
  tick: (rows: number) => Promise<void>,
  stream = true,
): Promise<number> {
  const columns = visibleColumns(source, options);
  const frame = buildFrame(source, columns, filtersOf(options));
  const base = stream ? 0 : sheet.rowCount;
  if (!stream) {
    const page = pageOf(columns, options, frame, base);
    sheet.views = page.views;
    sheet.pageSetup = page.pageSetup;
    sheet.headerFooter = page.headerFooter;
  }
  sheet.columns = columns.map((column, index) => ({
    key: column.key,
    width: frame.widths[index] ?? widthOf(column),
  }));
  const commit = (row: ExcelJS.Row): void => {
    if (stream) row.commit();
  };
  drawTop(sheet, frame, commit);
  // A form of a Thông tư is always indented as printed; another tree report only with "Include indentation".
  const indentKey =
    options.includeIndentation || source.form
      ? indentColumn(columns)
      : undefined;
  const indentAt = indentKey
    ? columns.findIndex((column) => column.key === indentKey)
    : -1;
  let written = 0;
  for await (const line of source.rows()) {
    const cells = columns.map((column) => {
      const value = line.cells[column.key] ?? null;
      if (value === null || value === '') return null;
      if (column.type === 'date' && typeof value === 'string')
        return dayDate(value);
      return value;
    });
    const row = sheet.addRow(cells);
    const bold = line.kind === 'group' || line.kind === 'total';
    // A converter does not fit a wrapped line's height by itself: a row holding a longer text gets the height of its lines, measured with
    // the real width of the text (text-width.ts); a one-line row gets no height, so every one of them is the same.
    const dataSize = bold && !!source.form ? 12 : 11;
    let lines = 1;
    columns.forEach((column, index) => {
      const value = cells[index];
      if (column.type === 'text' && typeof value === 'string')
        lines = Math.max(
          lines,
          linesIn(
            value,
            frame.widths[index] ?? 16,
            dataSize,
            bold ? 'b' : 'r',
            index === indentAt ? (line.indent ?? 0) : 0,
          ),
        );
    });
    if (lines > 1) row.height = rowHeightFor(lines, dataSize);
    columns.forEach((column, index) => {
      const cell = row.getCell(index + 1);
      const value = cells[index];
      // A form's main headings (TÀI SẢN, I., II., the grand totals) stand one size above its detail lines.
      const heading = bold && !!source.form;
      cell.font = bold
        ? { ...DATA_FONT, bold: true, ...(heading ? { size: 12 } : {}) }
        : DATA_FONT;
      cell.border = BORDER;
      const numeric =
        column.type === 'money' ||
        column.type === 'number' ||
        column.type === 'percent';
      if (numeric && typeof value === 'number') {
        cell.numFmt = localized(
          column.type === 'percent' ? PERCENT : figureFormat(value),
          options,
        );
        // One indent of room on the right: a figure otherwise touches the cell line and runs into the next column's text.
        cell.alignment = { vertical: 'middle', horizontal: 'right', indent: 1 };
      } else if (column.type === 'date') {
        cell.numFmt = DATE;
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else
        cell.alignment = {
          vertical: 'middle',
          wrapText: true,
          horizontal: column.align ?? (numeric ? 'right' : 'left'),
          ...(index === indentAt && line.indent ? { indent: line.indent } : {}),
        };
    });
    commit(row);
    written += 1;
    if (written % 500 === 0) await tick(written);
  }
  await tick(written);
  drawBottom(sheet, frame, commit);
  if (stream) sheet.commit();
  return written;
}

/** A streaming workbook with the report's one sheet. */
export async function writeXlsx(
  workbook: ExcelJS.stream.xlsx.WorkbookWriter,
  source: OutSource,
  options: OutOptions,
  tick: (rows: number) => Promise<void>,
): Promise<number> {
  const columns = visibleColumns(source, options);
  const frame = buildFrame(source, columns, filtersOf(options));
  const page = pageOf(columns, options, frame, 0);
  const sheet = workbook.addWorksheet(sheetName(source.title), {
    views: page.views,
    pageSetup: page.pageSetup,
    headerFooter: page.headerFooter,
  });
  return writeSheet(sheet, source, options, tick);
}

/** A streaming sheet takes no picture, so a file with the company's logo is built in memory, up to this many lines. */
export const LOGO_XLSX_ROWS_MAX = 20_000;

/** The Excel file with the logo above the table; nothing when the report is too long to build in memory. */
export async function buildLogoXlsx(
  source: OutSource,
  options: OutOptions,
  tick: (rows: number) => Promise<void>,
): Promise<{ bytes: Uint8Array; rows: number } | undefined> {
  if (!source.logo) return undefined;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName(source.title));
  addLetterImage(workbook, sheet, source.logo);
  let seen = 0;
  const guarded: OutSource = {
    ...source,
    async *rows() {
      for await (const row of source.rows()) {
        seen += 1;
        if (seen > LOGO_XLSX_ROWS_MAX)
          throw new PrintTooLarge(LOGO_XLSX_ROWS_MAX);
        yield row;
      }
    },
  };
  try {
    const rows = await writeSheet(sheet, guarded, options, tick, false);
    const buffer = await workbook.xlsx.writeBuffer();
    return { bytes: new Uint8Array(buffer), rows };
  } catch (error) {
    if (error instanceof PrintTooLarge) return undefined;
    throw error;
  }
}

// ------------------------------------------------------------------------------------------------------ CSV

const QUOTE_CHARS = /["\r\n]/u;

/** A text field as `csv.writer` writes it for the quoting mode. */
const field = (
  text: string,
  numeric: boolean,
  options: OutOptions['csv'],
): string => {
  const needs = (): boolean =>
    text.includes(options.delimiter) || QUOTE_CHARS.test(text);
  switch (options.quoting) {
    case 1:
      return `"${text.replace(/"/gu, '""')}"`;
    case 2:
      return numeric ? text : `"${text.replace(/"/gu, '""')}"`;
    case 3:
      return text;
    default:
      return needs() ? `"${text.replace(/"/gu, '""')}"` : text;
  }
};

const FORMULA = /^[=+\-@\t\r]/u;

const cellText = (
  value: OutCell,
  column: OutColumn,
  options: OutOptions['csv'],
): { text: string; numeric: boolean } => {
  if (value === null || value === '') return { text: '', numeric: false };
  if (typeof value === 'number') {
    const raw = String(value);
    // Quote "non-numeric" leaves a number bare; with another decimal separator the number is text, as in ERPNext.
    const text =
      options.quoting !== 2 && options.decimalSep && options.decimalSep !== '.'
        ? raw.replace('.', options.decimalSep)
        : raw;
    return { text, numeric: true };
  }
  if (column.type === 'date') return { text: dayText(value), numeric: false };
  return { text: FORMULA.test(value) ? `'${value}` : value, numeric: false };
};

/** The CSV of the report, line by line to `write`. Returns the number of data lines. */
export async function writeCsv(
  write: (chunk: string) => Promise<void> | void,
  source: OutSource,
  options: OutOptions,
  tick: (rows: number) => Promise<void>,
): Promise<number> {
  const columns = visibleColumns(source, options);
  const csv = options.csv;
  const line = (cells: readonly { text: string; numeric: boolean }[]): string =>
    cells
      .map((cell) => field(cell.text, cell.numeric, csv))
      .join(csv.delimiter) + '\r\n';
  const text = (value: string) => ({ text: value, numeric: false });
  const filters = filtersOf(options);
  for (const filter of filters)
    await write(line([text(filter.label), text(filter.value)]));
  if (filters.length) await write(line([]));
  await write(line(columns.map((column) => text(column.label))));
  const indentKey = options.includeIndentation
    ? indentColumn(columns)
    : undefined;
  let written = 0;
  let pending = '';
  for await (const row of source.rows()) {
    pending += line(
      columns.map((column) => {
        const cell = cellText(row.cells[column.key] ?? null, column, csv);
        return column.key === indentKey && row.indent
          ? { ...cell, text: `${'    '.repeat(row.indent)}${cell.text}` }
          : cell;
      }),
    );
    written += 1;
    if (written % 500 === 0) {
      await write(pending);
      pending = '';
      await tick(written);
    }
  }
  if (pending) await write(pending);
  await tick(written);
  return written;
}

// ------------------------------------------------------------------------------------------------------ PDF

/**
 * The report as a workbook ready to print: the title and the filters above the table, a page one sheet wide, the title
 * row repeated on every page. LibreOffice turns it into the PDF (`server/print/renderer.ts`).
 */
export async function buildPrintWorkbook(
  source: OutSource,
  options: OutOptions,
  heading: { readonly company: string; readonly printedAt: string },
  maxRows: number,
): Promise<{ bytes: Uint8Array; rows: number }> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName(source.title));
  // The letter head of the reports (`default_letter_head_report`) stands above the title, as ERPNext's report print draws it; its
  // words replace the company lines of the frame (they are the company's own heading), its pictures come first.
  const head = source.letterHead;
  const headText = head?.header.text.split('\n').filter(Boolean) ?? [];
  if (source.logo) addLetterImage(workbook, sheet, source.logo);
  if (head?.header.image) addLetterImage(workbook, sheet, head.header);
  for (const line of headText) {
    const row = sheet.addRow([line]);
    row.font = { name: FONT, size: 11, bold: true };
  }
  let rows = 0;
  const guarded: OutSource = {
    ...source,
    // A company named in the heading only (an email with no company row) still shows its name.
    ...(headText.length
      ? { company: undefined }
      : !source.company && heading.company
        ? {
            company: {
              name: heading.company,
              address: '',
              taxId: '',
              currency: 'VND',
            },
          }
        : {}),
    async *rows() {
      for await (const row of source.rows()) {
        rows += 1;
        if (rows > maxRows) throw new PrintTooLarge(maxRows);
        yield row;
      }
    },
  };
  // `writeSheet` draws the frame, the table and the signatures; its own filters line stays when the person asked for it.
  await writeSheet(
    sheet,
    guarded,
    // A print of a tree report is indented, as ERPNext's print tree is.
    { ...options, includeIndentation: source.tree },
    async () => undefined,
    false,
  );
  if (head?.footer.image) {
    sheet.addRow([]);
    addLetterImage(workbook, sheet, head.footer);
  }
  // A page footer cannot hold HTML or a picture: the footer of the letter head is its words, on every page.
  const footerWords = (head?.footer.text ?? '')
    .split('\n')
    .filter(Boolean)
    .join(' - ')
    .replace(/&/gu, '&&');
  sheet.headerFooter = {
    oddFooter: `&L&8${heading.printedAt}${footerWords ? `&C&8${footerWords}` : ''}&R&P/&N`,
  };
  const buffer = await workbook.xlsx.writeBuffer();
  return { bytes: new Uint8Array(buffer), rows };
}

/** The size of a PNG, GIF or JPEG data from its header; none for anything else. */
function imageSize(
  bytes: Uint8Array,
): { width: number; height: number } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length > 24 && view.getUint32(0) === 0x89504e47)
    return { width: view.getUint32(16), height: view.getUint32(20) };
  if (bytes.length > 10 && view.getUint32(0) === 0x47494638)
    return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let at = 2; at + 9 < bytes.length;) {
      if (bytes[at] !== 0xff) return undefined;
      const marker = bytes[at + 1] ?? 0;
      const length = view.getUint16(at + 2);
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker)
      )
        return {
          height: view.getUint16(at + 5),
          width: view.getUint16(at + 7),
        };
      at += 2 + length;
    }
  }
  return undefined;
}

/**
 * A letter head's picture (a data URL) at the next free rows of the sheet, as big as the letter head says (pixels; one of the two sizes
 * given takes the other from the picture's shape), with blank rows under it to hold it. A picture that cannot be read is left out.
 */
function addLetterImage(
  workbook: ExcelJS.Workbook,
  sheet: ExcelJS.Worksheet,
  part: {
    readonly image: string;
    readonly height: number;
    readonly width: number;
  },
): void {
  const match = /^data:image\/(png|jpeg|gif);base64,([A-Za-z0-9+/=]+)$/u.exec(
    part.image,
  );
  if (!match) return;
  const bytes = Buffer.from(match[2], 'base64');
  const natural = imageSize(bytes) ?? { width: 4, height: 1 };
  let height = part.height;
  let width = part.width;
  if (!height && !width) {
    height = Math.min(natural.height, 90);
    width = (height * natural.width) / natural.height;
  } else if (!width) width = (height * natural.width) / natural.height;
  else if (!height) height = (width * natural.height) / natural.width;
  const id = workbook.addImage({
    base64: part.image,
    extension: match[1] === 'jpeg' ? 'jpeg' : (match[1] as 'png' | 'gif'),
  });
  const first = sheet.rowCount;
  sheet.addImage(id, {
    tl: { col: 0, row: first },
    ext: { width: Math.round(width), height: Math.round(height) },
  });
  // A default row is 20 pixels high.
  for (let used = 0; used < Math.ceil(height / 20); used += 1) sheet.addRow([]);
}

export class PrintTooLarge extends Error {
  constructor(readonly max: number) {
    super(`A print holds at most ${max} lines.`);
  }
}

export type { OutRow };
