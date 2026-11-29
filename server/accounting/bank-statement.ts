import ExcelJS from 'exceljs';

import { AccountingError } from './errors.js';
import type { AmountFormat, ColumnTarget } from './bank-types.js';

/**
 * Reading a bank statement (B15, docs/design/accounting-fields/gd2-ngan-hang.md section 3): the functions of ERPNext's
 * `bank_statement_import_log.py` (`detect_header_row`, `detect_column_mapping`, `extract_transaction_rows`, `get_file_properties`,
 * `compute_final_transactions`, `get_float_amount`, `get_amount_cr_dr_marker`) ported one by one, plus the readers of the
 * file types the app takes: .xlsx, .csv and MT940 text. A .xls file and a PDF are not read (`ACCOUNTING_BANK_STATEMENT_FORMAT`).
 */

export type Cell = string | number | Date | null | undefined;
export type Grid = Cell[][];

const refuse = (
  reason: 'ACCOUNTING_BANK_STATEMENT_FORMAT' | 'ACCOUNTING_BANK_STATEMENT_PASSWORD' | 'ACCOUNTING_BANK_STATEMENT_EMPTY',
  message: string,
): never => {
  throw new AccountingError(reason, message);
};

// ---------------------------------------------------------------------------------------------------------------------
// Readers

const plainValue = (value: ExcelJS.CellValue): Cell => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date || typeof value === 'number' || typeof value === 'string')
    return value;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if ('richText' in value) return value.richText.map((part) => part.text).join('');
  if ('result' in value) return plainValue(value.result);
  if ('text' in value) return String(value.text);
  return null;
};

/** A CSV file: quotes, doubled quotes and line breaks inside quotes; the delimiter is the commonest of `,` `;` tab. */
export function parseCsv(text: string): Grid {
  const body = text.replace(/^\uFEFF/u, '');
  const first = body.split(/\r?\n/u, 5).join('\n');
  const delimiter = [',', ';', '\t'].sort(
    (a, b) => first.split(b).length - first.split(a).length,
  )[0];
  const rows: Grid = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let at = 0; at < body.length; at += 1) {
    const char = body[at];
    if (quoted) {
      if (char === '"' && body[at + 1] === '"') {
        field += '"';
        at += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && body[at + 1] === '\n') at += 1;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else field += char;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * An MT940 text (tags :61: and :86:): one row for each statement line, in the layout the importer maps by header:
 * Date, Debit/Credit (C or D; a reversal flips it), Amount, Reference, Description. `:62F:` gives the closing balance, kept as a
 * last row whose date is the statement's and whose Balance column is the balance (no amount, so it is not a transaction).
 */
export function parseMt940(text: string): Grid {
  const lines = text.replace(/\r/gu, '').split('\n');
  const grid: Grid = [['Date', 'Debit/Credit', 'Amount', 'Reference', 'Description', 'Balance']];
  let current: Cell[] | null = null;
  for (const line of lines) {
    const entry = /^:61:(\d{2})(\d{2})(\d{2})(?:\d{4})?(R?[CD])[A-Z]?([\d,]+)([A-Z0-9]{4})([^/\n]*)/u.exec(line);
    if (entry) {
      const [, yy, mm, dd, mark, amount, , reference] = entry;
      const year = Number(yy) + (Number(yy) < 70 ? 2000 : 1900);
      const reversed = mark.startsWith('R');
      const credit = mark.endsWith('C') !== reversed;
      current = [
        `${year}-${mm}-${dd}`,
        credit ? 'C' : 'D',
        amount.replace(',', '.'),
        (reference ?? '').trim(),
        '',
        null,
      ];
      grid.push(current);
    } else if (line.startsWith(':86:') && current) current[4] = line.slice(4).trim();
    else if (current && !line.startsWith(':')) current[4] = `${typeof current[4] === 'string' ? current[4] : ''} ${line.trim()}`.trim();
    else {
      const closing = /^:62[FM]:([CD])(\d{2})(\d{2})(\d{2})[A-Z]{3}([\d,]+)/u.exec(line);
      if (closing) {
        const year = Number(closing[2]) + (Number(closing[2]) < 70 ? 2000 : 1900);
        const value = Number(closing[5].replace(',', '.'));
        const last = grid[grid.length - 1];
        if (last && last.length >= 6 && String(last[0]) === `${year}-${closing[3]}-${closing[4]}`)
          last[5] = String(closing[1] === 'D' ? -value : value);
      }
      current = null;
    }
  }
  if (grid.length < 2) refuse('ACCOUNTING_BANK_STATEMENT_EMPTY', 'The MT940 file has no statement lines.');
  return grid;
}

/** `get_data`: the rows of the file as text, numbers and dates. `password` is for a protected file. */
export async function readGrid(name: string, bytes: Uint8Array, _password?: string | null): Promise<Grid> {
  const extension = /\.([^.]+)$/u.exec(name.toLowerCase())?.[1] ?? '';
  if (extension === 'xlsx') {
    // An encrypted workbook is an OLE file, not a zip: the app cannot open it with a password.
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf)
      refuse(
        'ACCOUNTING_BANK_STATEMENT_PASSWORD',
        'The statement file is protected; save it without a password first.',
      );
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(Buffer.from(bytes) as unknown as ExcelJS.Buffer);
    } catch {
      return refuse('ACCOUNTING_BANK_STATEMENT_FORMAT', 'The file is not an Excel workbook (.xlsx).');
    }
    const sheet = workbook.worksheets[0];
    if (!sheet) return refuse('ACCOUNTING_BANK_STATEMENT_EMPTY', 'The workbook has no sheet.');
    const grid: Grid = [];
    sheet.eachRow({ includeEmpty: true }, (row, number) => {
      const cells: Cell[] = [];
      for (let column = 1; column <= row.cellCount; column += 1)
        cells.push(plainValue(row.getCell(column).value));
      grid[number - 1] = cells;
    });
    for (let at = 0; at < grid.length; at += 1) grid[at] ??= [];
    return grid;
  }
  const text = new TextDecoder('utf-8').decode(bytes);
  if (extension === 'csv') return parseCsv(text);
  if (extension === 'sta' || extension === 'mt940' || (extension === 'txt' && /^:20:/mu.test(text)))
    return parseMt940(text);
  return refuse(
    'ACCOUNTING_BANK_STATEMENT_FORMAT',
    'A statement file is .xlsx, .csv or MT940 (.sta, .mt940, .txt).',
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Amounts

/**
 * `get_float_amount`. ERPNext reads "1,234.50" and cannot read "1.234,50" or "1.234.567"; the Vietnamese way (a dot for thousands, a
 * comma for decimals) is read here as well, which ERPNext does not (a recorded deviation).
 */
export function floatAmount(amount: unknown): number | null {
  if (!amount) return null;
  if (typeof amount === 'string') {
    let text = amount.toLowerCase().replace(/\s/gu, '').replace(/cr/gu, '').replace(/dr/gu, '');
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/u.test(text) || /^-?\d+,\d{1,2}$/u.test(text))
      text = text.replace(/\./gu, '').replace(',', '.');
    else text = text.replace(/,/gu, '');
    text = text.replace(/[^\d.-]/gu, '');
    if (!/^-?(\d+\.?\d*|\.\d+)$/u.test(text)) return null;
    return Number(text);
  }
  if (typeof amount === 'number') return Number.isFinite(amount) ? amount : null;
  return null;
}

const MARKER = /^\s*(cr|dr)(?![a-zA-Z])\.?|(?:^|[\s\d.)])(cr|dr)\b\.?\s*$/iud;

/** `get_amount_cr_dr_marker`: "cr" or "dr" when the amount cell carries its own direction marker. */
export function crDrMarker(amount: unknown): 'cr' | 'dr' | null {
  if (typeof amount !== 'string') return null;
  const match = MARKER.exec(amount);
  if (!match?.indices) return null;
  const group = match[1] ? 1 : 2;
  const span = match.indices[group];
  if (!span) return null;
  // Only the marker is taken out; the character the pattern anchored on stays in the remainder.
  const remainder = amount.slice(0, span[0]) + amount.slice(span[1]);
  if (!/\d/u.test(remainder)) return null;
  if ([...remainder].filter((char) => /\p{L}/u.test(char)).length > 3) return null;
  return match[group].toLowerCase() as 'cr' | 'dr';
}

// ---------------------------------------------------------------------------------------------------------------------
// Dates

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** The date formats the importer tells apart, in strptime notation (the notation `detected_date_format` is stored in). */
export function guessDateFormat(text: string): string | null {
  const value = text.trim();
  let match = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?:[ T].*)?$/u.exec(value);
  if (match) return `%Y${match[2]}%m${match[2]}%d`;
  match = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/u.exec(value);
  if (match) {
    const first = Number(match[1]);
    const second = Number(match[3]);
    if (first <= 12 && second > 12) return `%m${match[2]}%d${match[2]}%Y`;
    return `%d${match[2]}%m${match[2]}%Y`;
  }
  match = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{2})$/u.exec(value);
  if (match) return `%d${match[2]}%m${match[2]}%y`;
  match = /^(\d{1,2})([- ])([A-Za-z]{3,9})\2(\d{4})$/u.exec(value);
  if (match) return `%d${match[2]}${match[3].length === 3 ? '%b' : '%B'}${match[2]}%Y`;
  return null;
}

const pad = (n: number): string => String(n).padStart(2, '0');
const monthOf = (name: string): number => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/** `datetime.strptime` for the formats above; `null` when the text does not fit. Gives `YYYY-MM-DD`. */
export function parseDate(text: string, format: string): string | null {
  const names: string[] = [];
  const pattern = format.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&').replace(/%([dmYybB])/gu, (_all, code: string) => {
    names.push(code);
    if (code === 'Y') return '(\\d{4})';
    if (code === 'b' || code === 'B') return '([A-Za-z]{3,9})';
    if (code === 'y') return '(\\d{2})';
    return '(\\d{1,2})';
  });
  const match = new RegExp(`^${pattern}`, 'u').exec(text.trim());
  if (!match) return null;
  let year = 0;
  let month = 0;
  let day = 0;
  names.forEach((code, at) => {
    const part = match[at + 1];
    if (code === 'Y') year = Number(part);
    else if (code === 'y') year = Number(part) + (Number(part) < 70 ? 2000 : 1900);
    else if (code === 'm') month = Number(part);
    else if (code === 'd') day = Number(part);
    else month = monthOf(part);
  });
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    !year ||
    month < 1 ||
    month > 12 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Header, columns, rows

const HEADER_KEYWORDS = [
  'date',
  'amount',
  'description',
  'reference',
  'transaction',
  'type',
  'cr',
  'dr',
  'deposit',
  'withdrawal',
  'balance',
  // Vietnamese bank exports (erp2 beyond ERPNext, whose lists are English only): a statement headed "Ngày giao dịch / Diễn giải /
  // Rút ra / Nộp vào" is read without a person choosing every column.
  'ngày',
  'số tiền',
  'diễn giải',
  'nội dung',
  'tham chiếu',
  'ghi nợ',
  'ghi có',
  'rút ra',
  'nộp vào',
  'số dư',
];

/** `STANDARD_VARIABLES`, in the order ERPNext tries them. */
const STANDARD_VARIABLES: readonly [ColumnTarget, readonly string[]][] = [
  ['date', ['date', 'transaction date', 'ngày']],
  [
    'debitCredit',
    ['transaction type', 'cr/dr', 'dr/cr', 'debit/credit', 'credit/debit', 'debit / credit', 'credit / debit'],
  ],
  ['withdrawal', ['withdrawal', 'debit', 'rút ra', 'ghi nợ', 'phát sinh nợ']],
  ['deposit', ['deposit', 'credit', 'nộp vào', 'ghi có', 'phát sinh có']],
  ['amount', ['amount', 'số tiền']],
  ['description', ['description', 'particulars', 'remarks', 'narration', 'detail', 'reference', 'diễn giải', 'nội dung', 'mô tả']],
  ['reference', ['reference', 'ref', 'tran id', 'transaction id', 'cheque', 'check', 'id', 'chq', 'tham chiếu', 'mã giao dịch']],
  ['balance', ['balance', 'số dư']],
];

export interface ColumnGuess {
  readonly index: number;
  readonly headerText: string;
  readonly variable: string;
  mapsTo: ColumnTarget;
}

/** `detect_header_row`: the row with the most cells holding a banking word, and that count. */
export function detectHeaderRow(data: Grid): { index: number; score: number } {
  let index = 0;
  let best = 0;
  data.forEach((row, at) => {
    let valid = 0;
    for (const cell of row) {
      if (!cell || typeof cell !== 'string') continue;
      if (HEADER_KEYWORDS.some((word) => cell.toLowerCase().includes(word))) valid += 1;
    }
    if (valid > best) {
      best = valid;
      index = at;
    }
  });
  return { index, score: best };
}

/** `detect_column_mapping`: each text cell of the header to a standard column or "doNotImport"; the first match of a name wins. */
export function detectColumnMapping(header: readonly Cell[]): ColumnGuess[] {
  const taken = new Set<ColumnTarget>();
  const columns: ColumnGuess[] = [];
  header.forEach((cell, index) => {
    if (!cell || typeof cell !== 'string') return;
    const column: ColumnGuess = {
      index,
      headerText: cell,
      variable: cell.trim().toLowerCase().replace(/ /gu, '_').replace(/\?/gu, '').replace(/\./gu, ''),
      mapsTo: 'doNotImport',
    };
    const lower = cell.toLowerCase().replace(/\./gu, '');
    for (const [target, names] of STANDARD_VARIABLES)
      if (names.some((name) => lower.includes(name)) && !taken.has(target)) {
        column.mapsTo = target;
        taken.add(target);
        break;
      }
    columns.push(column);
  });
  return columns;
}

export const isMeaningfulMapping = (columns: readonly ColumnGuess[]): boolean =>
  columns.some((column) => column.mapsTo !== 'doNotImport');

export interface TransactionRow {
  /** The row of the file (1-based) the line came from. */
  readonly sourceRow: number;
  readonly dateFormat: string;
  date?: Cell;
  amount?: Cell;
  withdrawal?: Cell;
  deposit?: Cell;
  balance?: Cell;
  reference?: Cell;
  description?: Cell;
  debitCredit?: Cell;
  transactionType?: Cell;
  includedFee?: Cell;
  excludedFee?: Cell;
  partyName?: Cell;
  partyAccountNumber?: Cell;
  partyIban?: Cell;
  transactionId?: Cell;
}

const FIELD_OF: Partial<Record<ColumnTarget, keyof TransactionRow>> = {
  date: 'date',
  amount: 'amount',
  withdrawal: 'withdrawal',
  deposit: 'deposit',
  balance: 'balance',
  reference: 'reference',
  description: 'description',
  debitCredit: 'debitCredit',
  transactionType: 'transactionType',
  includedFee: 'includedFee',
  excludedFee: 'excludedFee',
  partyName: 'partyName',
  partyAccountNumber: 'partyAccountNumber',
  partyIban: 'partyIban',
};

const isoOf = (date: Date): string => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

/** `extract_transaction_rows`: from the row after the header (all rows when `headerIndex` is -1) those with a date and a number. */
export function extractTransactionRows(
  data: Grid,
  columns: Partial<Record<ColumnTarget, number>>,
  headerIndex: number,
): { rows: TransactionRow[]; start: number | null; end: number | null } {
  const cell = (row: readonly Cell[], key: ColumnTarget): Cell => {
    const at = columns[key];
    return at === undefined || at >= row.length ? null : row[at];
  };
  const rows: TransactionRow[] = [];
  let start: number | null = null;
  let end: number | null = null;
  const base = headerIndex + 1;
  data.slice(base).forEach((row, offset) => {
    let date = cell(row, 'date');
    if (!date) return;
    if (date instanceof Date) date = isoOf(date);
    if (typeof date !== 'string') return;
    if (!cell(row, 'amount') && !cell(row, 'withdrawal') && !cell(row, 'deposit')) return;
    const dateFormat = guessDateFormat(date);
    if (!dateFormat) return;
    if (
      !floatAmount(cell(row, 'amount')) &&
      !floatAmount(cell(row, 'withdrawal')) &&
      !floatAmount(cell(row, 'deposit'))
    )
      return;
    if (start === null) start = base + offset;
    end = base + offset;
    const item: TransactionRow = { sourceRow: base + offset + 1, dateFormat };
    for (const [target, field] of Object.entries(FIELD_OF) as [ColumnTarget, keyof TransactionRow][])
      if (target in columns) (item as unknown as Record<string, Cell>)[field] = cell(row, target);
    rows.push(item);
  });
  return { rows, start, end };
}

/** `get_file_properties`: the commonest date format and the amount format the rows vote for. */
export function fileProperties(rows: readonly TransactionRow[]): { dateFormat: string; amountFormat: AmountFormat } {
  const dates = new Map<string, number>([['%d/%m/%Y', 0]]);
  const amounts = new Map<AmountFormat, number>([
    ['separateColumns', 0],
    ['amountCrDr', 0],
    ['amountSigned', 0],
    ['typeCrDr', 0],
    ['typeDepositWithdrawal', 0],
    ['typeCD', 0],
  ]);
  let hasMarker = false;
  const vote = (format: AmountFormat) => amounts.set(format, (amounts.get(format) ?? 0) + 1);
  for (const row of rows) {
    if (row.dateFormat) dates.set(row.dateFormat, (dates.get(row.dateFormat) ?? 0) + 1);
    if (row.withdrawal || row.deposit) {
      vote('separateColumns');
      continue;
    }
    if (!row.amount) continue;
    const type = String(row.debitCredit ?? '').trim().toLowerCase();
    if (crDrMarker(row.amount)) {
      hasMarker = true;
      vote('amountCrDr');
    } else if (type.includes('deposit') || type.includes('withdrawal')) vote('typeDepositWithdrawal');
    else if (type === 'c' || type === 'd') vote('typeCD');
    else if (['cr', 'dr', 'debit'].some((token) => type.includes(token))) vote('typeCrDr');
    else vote('amountSigned');
  }
  const top = <K>(map: Map<K, number>): K =>
    [...map.entries()].reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0];
  let amountFormat = top(amounts);
  if (!amounts.get(amountFormat)) amountFormat = 'amountSigned';
  if (hasMarker && amountFormat === 'amountSigned') amountFormat = 'amountCrDr';
  return { dateFormat: top(dates), amountFormat };
}

export interface FinalTransaction {
  readonly sourceRow: number;
  readonly date: string | null;
  readonly withdrawal: number;
  readonly deposit: number;
  readonly balance: number | null;
  readonly row: TransactionRow;
}

/** `compute_final_transactions`: the date as `YYYY-MM-DD` (null when it cannot be read) and the amount split into the two sides. */
export function computeFinalTransactions(
  rows: readonly TransactionRow[],
  dateFormat: string,
  amountFormat: AmountFormat,
): FinalTransaction[] {
  let unmarkedIsDeposit = false;
  if (amountFormat === 'amountCrDr') {
    const markers = new Set(rows.map((row) => crDrMarker(row.amount)));
    markers.delete(null);
    unmarkedIsDeposit = markers.size === 1 && markers.has('dr');
  }
  const split = (row: TransactionRow): [number, number] => {
    if (amountFormat === 'separateColumns')
      return [floatAmount(row.withdrawal) ?? 0, floatAmount(row.deposit) ?? 0];
    if (amountFormat === 'amountCrDr') {
      const marker = crDrMarker(row.amount);
      const signed = floatAmount(row.amount) ?? 0;
      if (marker) return marker === 'cr' ? [0, Math.abs(signed)] : [Math.abs(signed), 0];
      let deposit = unmarkedIsDeposit;
      if (signed < 0) deposit = !deposit;
      return deposit ? [0, Math.abs(signed)] : [Math.abs(signed), 0];
    }
    if (amountFormat === 'amountSigned') {
      const amount = floatAmount(row.amount ?? '0') ?? 0;
      return amount > 0 ? [0, Math.abs(amount)] : [Math.abs(amount), 0];
    }
    const type = String(row.debitCredit ?? '').trim().toLowerCase();
    const amount = Math.abs(floatAmount(row.amount ?? '0') ?? 0);
    if (amountFormat === 'typeCrDr') return type.includes('cr') ? [0, amount] : [amount, 0];
    if (amountFormat === 'typeCD') return type === 'c' ? [0, amount] : [amount, 0];
    return type.includes('deposit') ? [0, amount] : [amount, 0];
  };
  return rows.map((row) => {
    let date: string | null = null;
    const raw = row.date;
    if (raw instanceof Date) date = isoOf(raw);
    else if (typeof raw === 'string')
      // ERPNext parses every row with the commonest format; a row of another format is read by its own.
      date = parseDate(raw, dateFormat) ?? parseDate(raw, row.dateFormat);
    const [withdrawal, deposit] = split(row);
    const balance = floatAmount(row.balance);
    return { sourceRow: row.sourceRow, date, withdrawal, deposit, balance, row };
  });
}

/** `set_closing_balance`: the first and last day of the lines, and the balance the last of them states. */
export function statementBounds(final: readonly FinalTransaction[]): {
  startDate: string | null;
  endDate: string | null;
  closingBalance: number | null;
} {
  let startDate: string | null = null;
  let endDate: string | null = null;
  let closingBalance: number | null = null;
  for (const item of final) {
    if (!item.date) continue;
    if (startDate === null || item.date < startDate) startDate = item.date;
    if (endDate === null || item.date >= endDate) {
      endDate = item.date;
      closingBalance = item.balance;
    }
  }
  return { startDate, endDate, closingBalance };
}

/** `set_total_debits_and_credits`. */
export function statementTotals(final: readonly FinalTransaction[]): {
  totalDebits: number;
  totalCredits: number;
  totalDebitTransactions: number;
  totalCreditTransactions: number;
} {
  const totals = { totalDebits: 0, totalCredits: 0, totalDebitTransactions: 0, totalCreditTransactions: 0 };
  for (const item of final) {
    if (item.withdrawal > 0) {
      totals.totalDebits += item.withdrawal;
      totals.totalDebitTransactions += 1;
    }
    if (item.deposit > 0) {
      totals.totalCredits += item.deposit;
      totals.totalCreditTransactions += 1;
    }
  }
  return totals;
}
