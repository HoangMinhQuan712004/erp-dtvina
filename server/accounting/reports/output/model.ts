/**
 * What every accounting report hands to the common output (Excel, CSV and PDF): a table of typed columns and rows, the
 * way ERPNext's `export_query` gets `columns` and `result`. Each report builds its own source from its own service
 * (`sources-*.ts`); the writers (`writers.ts`) know nothing about a report.
 *
 * A date is the day text `YYYY-MM-DD` in a `date` column and is written as a date (a date cell in Excel, `dd/MM/yyyy` in
 * CSV and PDF); nothing writes the ISO text. A name is the readable name, never an id.
 */
import type {
  LetterHeadPart,
  LetterHeadParts,
} from '../../../print/letter-head.js';

export type ColumnType = 'text' | 'money' | 'number' | 'percent' | 'date';

export interface OutColumn {
  readonly key: string;
  readonly label: string;
  readonly type: ColumnType;
  /** Width in characters; a default from the label when absent. */
  readonly width?: number;
  /** ERPNext's hidden columns: written only with "Include hidden columns". */
  readonly hidden?: boolean;
  /** Left out of a PDF that has no "Pick columns" choice (a wide book prints its main columns); an Excel file keeps it. */
  readonly printHidden?: boolean;
  /** A tree report indents this column (ERPNext's first column); the first text column when none is marked. */
  readonly tree?: boolean;
  /** A heading over this and the neighbouring columns that share it (a form's "Quý II" over two columns); a second header line is written. */
  readonly group?: string;
  /** How the cells sit; a code column (Mã số, Thuyết minh) is centred. Numbers are right, text is left by default. */
  readonly align?: 'left' | 'center' | 'right';
}

export type OutCell = string | number | null;

/**
 * `row` an ordinary line, `group` a heading or a parent line (bold), `total` a sum under its group or the grand total
 * (bold). ERPNext's `add_total_row` is the last `total` row.
 */
export type OutRowKind = 'row' | 'group' | 'total';

export interface OutRow {
  readonly cells: Readonly<Record<string, OutCell | undefined>>;
  /** Tree reports only: how deep the line sits (ERPNext's `indent`). */
  readonly indent?: number;
  readonly kind?: OutRowKind;
}

/** The company lines at the top of every file (Excel and PDF): its page data, any line that is empty is left out. */
export interface OutCompany {
  readonly name: string;
  readonly address: string;
  readonly taxId: string;
  /** The company's currency (`VND`): the "Đơn vị tính" line of a file that has money columns. */
  readonly currency: string;
}

/** The words of the frame in the person's language (the forms of a Thông tư keep their own Vietnamese words). */
export interface FrameWords {
  readonly taxId: string;
  readonly unit: string;
  readonly madeOn: string;
  readonly preparer: string;
  readonly accountant: string;
  readonly director: string;
  readonly sign: string;
  readonly signStamp: string;
}

/**
 * A form of a Thông tư (B01, B02, B03, B09...): its printed words are the circular's and stay Vietnamese. The writers draw them as
 * the paper form is: "Mẫu số" and its issuing line at the right of the company, the title, the lines under it, the numbered
 * header row, and the signatures with their notes at the bottom.
 */
export interface OutForm {
  readonly code: string;
  readonly issued: string;
  readonly title: string;
  /** The lines under the title; the period line is already written in. */
  readonly lines: readonly string[];
  readonly signOff: string;
  readonly signers: readonly (readonly [string, string])[];
  readonly notes: readonly string[];
}

export interface OutSource {
  /** The report's name in the person's language. */
  readonly title: string;
  /** A tree report asks for "Include indentation", as ERPNext's `tree_report`. */
  readonly tree: boolean;
  readonly columns: readonly OutColumn[];
  /** The lines, in order; a large ledger reads its next page only when this is asked for the next line. */
  rows(): AsyncIterable<OutRow>;
  /** A short line under the title ("01/01/2026 - 31/12/2026"), written in PDF headings only. */
  readonly period?: string;
  /** The letter head a printed report carries (company `default_letter_head_report`); a print reads it, a file does not. */
  readonly letterHead?: LetterHeadParts;
  /** Who the file is for; lines the company page has not filled are not written. */
  readonly company?: OutCompany;
  readonly words?: FrameWords;
  /** A form of a Thông tư; any other report takes the common frame. */
  readonly form?: OutForm;
  /** The row of column numbers (1, 2, 3...) under the header, as the forms of a Thông tư have. */
  readonly numberRow?: boolean;
  /** The company's logo, at the top of a print or an Excel file whose letter head has no picture of its own. */
  readonly logo?: LetterHeadPart;
}

export interface OutFilter {
  readonly label: string;
  readonly value: string;
}

export interface CsvOptions {
  readonly delimiter: string;
  /** 0 minimal, 1 all, 2 non-numeric (ERPNext's `csv.QUOTE_*`), 3 none. */
  readonly quoting: 0 | 1 | 2 | 3;
  readonly decimalSep: string;
}

export interface OutOptions {
  readonly format: 'xlsx' | 'csv' | 'pdf';
  readonly includeFilters: boolean;
  readonly includeIndentation: boolean;
  readonly includeHiddenColumns: boolean;
  readonly appliedFilters: readonly OutFilter[];
  readonly csv: CsvOptions;
  /** The person's choice for a print; a file with no choice is laid out by its width (seven columns or more go landscape). */
  readonly orientation?: 'portrait' | 'landscape';
  /** The columns a print picks (ERPNext "Pick columns"); every visible column when absent. */
  readonly pick?: readonly string[];
  /** The language of the person who exports (`vi-VN`): a PDF in Vietnamese groups thousands with "." and splits decimals with ",". */
  readonly locale?: string;
}

export const DEFAULT_CSV: CsvOptions = {
  delimiter: ',',
  quoting: 2,
  decimalSep: '.',
};

export const defaultOptions = (
  format: OutOptions['format'] = 'xlsx',
): OutOptions => ({
  format,
  includeFilters: false,
  includeIndentation: false,
  includeHiddenColumns: false,
  appliedFilters: [],
  csv: DEFAULT_CSV,
});

/** `YYYY-MM-DD` as the person reads it. */
export const dayText = (value: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
};
