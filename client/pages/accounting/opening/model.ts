import type { DocumentTypeDescription } from '#components/document-list';

import type { LineRules } from '../../catalogs/conditions.js';
import { knownDimensionFieldnames } from '../dimensions/use-dimensions.js';
import { isBlankLine, type LineDraft } from '../../catalogs/form-model.js';
import type { LinesSpec, Values } from '../../catalogs/lines-editor.js';

/**
 * The opening invoice tool (docs/design/accounting-ui.md 7.5, docs/design/accounting-fields/so-va-thanh-toan.md 7.1 and 7.2): the
 * rows of its table, which cells they have for each kind of invoice, how a paste from Excel becomes rows, how the rows become the
 * request, and how the answer of the server comes back onto the rows. Nothing here draws.
 */

export type InvoiceType = 'sales' | 'purchase';

/** The name of the line table, the key of its problems (`lines.rows.<i>.<field>`). */
export const ROWS = 'rows';

/** The cells of a row, in the order a pasted line gives them (the party, then the number, the dates, the amount). */
export const PASTE_COLUMNS = [
  'party',
  'invoiceNumber',
  'postingDate',
  'dueDate',
  'outstandingAmount',
  'supplierInvoiceDate',
] as const;

/** The head of the tool: what is common to every row. */
export interface Head {
  readonly invoiceType: InvoiceType;
  readonly createMissingParty: boolean;
  readonly costCenter: string;
  /** The group of the suppliers the tool makes; asked only when it makes them. */
  readonly supplierGroup: string;
  /**
   * The project and the dimensions of every invoice (`project` and the `fieldname` of each dimension): what a row names none of takes the
   * tool's (`get_invoice_dict`). Empty when the company has none in use.
   */
  readonly extra?: Readonly<Record<string, string>>;
}

/** The cells of a dimension or project, in the tool's head and in a row: the project and the dimensions in use. */
export const extraCells = (): readonly string[] => [
  ...knownDimensionFieldnames(),
  'project',
];

export const partyCatalog = (type: InvoiceType): 'customer' | 'supplier' =>
  type === 'sales' ? 'customer' : 'supplier';

/** Where a catalog cell of the table lists its choices: an invoice type has the same catalogs in its head. */
export const sourceOf = (
  type: InvoiceType,
  field: string,
): string | undefined => {
  const invoice = type === 'sales' ? 'salesInvoice' : 'purchaseInvoice';
  if (field === 'party')
    return `documents/${invoice}/options/${partyCatalog(type)}`;
  if (field === 'costCenter') return `documents/${invoice}/options/costCenter`;
  if (field === 'temporaryOpeningAccount')
    return 'documents/journalEntry/options/accounts.account';
  return undefined;
};

const title = (field: string) => `accountingOpening.fields.${field}`;

/** The table as the line editor wants it described: one column per cell of 7.2 that stage 1 has. */
export function lineDescription(
  type: InvoiceType,
): DocumentTypeDescription['lines'][number] {
  const base = { common: false, filterable: false, searchable: false } as const;
  return {
    key: ROWS,
    title: 'accountingOpening.table.title',
    fields: [
      {
        ...base,
        name: 'party',
        type: 'catalog',
        catalog: partyCatalog(type),
        title: title(type === 'sales' ? 'customer' : 'supplier'),
      },
      {
        ...base,
        name: 'partyName',
        type: 'string',
        title: title('partyName'),
        maxLength: 140,
      },
      {
        ...base,
        name: 'invoiceNumber',
        type: 'string',
        title: title('invoiceNumber'),
        maxLength: 140,
      },
      {
        ...base,
        name: 'postingDate',
        type: 'date',
        title: title('postingDate'),
      },
      { ...base, name: 'dueDate', type: 'date', title: title('dueDate') },
      {
        ...base,
        name: 'outstandingAmount',
        type: 'decimal',
        title: title('outstandingAmount'),
        required: true,
      },
      {
        ...base,
        name: 'supplierInvoiceDate',
        type: 'date',
        title: title('supplierInvoiceDate'),
      },
      {
        ...base,
        name: 'temporaryOpeningAccount',
        type: 'catalog',
        catalog: 'account',
        title: title('temporaryOpeningAccount'),
      },
      {
        ...base,
        name: 'itemName',
        type: 'string',
        title: title('itemName'),
        maxLength: 140,
      },
      { ...base, name: 'qty', type: 'decimal', title: title('qty') },
      {
        ...base,
        name: 'costCenter',
        type: 'catalog',
        catalog: 'costCenter',
        title: title('costCenter'),
      },
    ],
  };
}

/** The `depends_on` and `mandatory_depends_on` of 7.2, read against the head (`parent`). */
export const ROW_RULES: LineRules = {
  depends: {
    party: { field: 'createMissingParty', parent: true, oneOf: ['false'] },
    partyName: { field: 'createMissingParty', parent: true, oneOf: ['true'] },
    supplierInvoiceDate: {
      field: 'invoiceType',
      parent: true,
      oneOf: ['purchase'],
    },
  },
  mandatory: {
    party: { field: 'createMissingParty', parent: true, oneOf: ['false'] },
    partyName: { field: 'createMissingParty', parent: true, oneOf: ['true'] },
  },
};

const text = (value: string | undefined): string => (value ?? '').trim();

/** The head's values as the line editor's rules read them. */
export const parentOf = (head: Head): Values => ({
  invoiceType: head.invoiceType,
  createMissingParty: head.createMissingParty ? 'true' : 'false',
});

/** Rows have a posting date and a due date of today unless told otherwise (7.2: both default to `Today`). */
export const startOf = (today: string): Values => ({
  postingDate: today,
  dueDate: today,
  qty: '1',
});

/** An amount typed in a cell, as a number; `null` when the cell is empty or holds no figure. */
export function amountOf(value: string | undefined): number | null {
  const raw = text(value).replace(/\s/gu, '');
  if (!raw) return null;
  return parseAmount(raw);
}

/**
 * A figure as people write it in a sheet: `1.200.000`, `1,200,000`, `1.200.000,50`, `1200000.5`. The last separator with one or
 * two digits after it is the decimal point; the others group thousands.
 */
export function parseAmount(raw: string): number | null {
  let value = raw.replace(/[^\d.,-]/gu, '');
  if (!/\d/u.test(value)) return null;
  const negative = value.startsWith('-');
  value = value.replace(/-/gu, '');
  const dots = (value.match(/\./gu) ?? []).length;
  const commas = (value.match(/,/gu) ?? []).length;
  const last = Math.max(value.lastIndexOf('.'), value.lastIndexOf(','));
  let decimal = false;
  if (last >= 0) {
    if (dots > 0 && commas > 0) decimal = true;
    else if (dots + commas === 1) decimal = value.length - last - 1 !== 3;
  }
  value = decimal
    ? `${value.slice(0, last).replace(/[.,]/gu, '')}.${value.slice(last + 1)}`
    : value.replace(/[.,]/gu, '');
  const number = Number(value);
  return Number.isFinite(number) ? (negative ? -number : number) : null;
}

/** A day typed as people write it (`31/12/2025`, `2025-12-31`, `31-12-2025`, `31.12.2025`), as `YYYY-MM-DD`; `null` when it is not a day. */
export function parseDay(raw: string): string | null {
  const value = text(raw);
  let year: number;
  let month: number;
  let day: number;
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/u.exec(value);
  const local = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/u.exec(value);
  if (iso)
    [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])] as [
      number,
      number,
      number,
    ];
  else if (local)
    [day, month, year] = [
      Number(local[1]),
      Number(local[2]),
      Number(local[3]),
    ] as [number, number, number];
  else return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export interface PastedRow {
  /** What the first cell said: a name or a code, for the person or for a lookup. */
  readonly party: string;
  readonly values: Values;
  /** Cells that could not be read (a date that is no date, an amount that is no number), by field. */
  readonly unreadable: readonly string[];
}

export interface Pasted {
  readonly rows: readonly PastedRow[];
  /** A first line that names the columns, which is not a row. */
  readonly header: boolean;
}

/**
 * Lines pasted from a sheet: cells split by a tab (a sheet copies that way), else by `;` (a CSV of the people who use the comma as
 * a decimal point), else by a comma. The columns are `PASTE_COLUMNS`; a first line whose amount is no number is a heading and is
 * skipped. A day or an amount that cannot be read is left empty and named in `unreadable`, so the person sees which cell to fix.
 */
export function parsePaste(
  raw: string,
  today: string,
  purchase: boolean,
): Pasted {
  const lines = raw.split(/\r?\n/u).filter((line) => line.trim() !== '');
  if (!lines.length) return { rows: [], header: false };
  const splitter = lines.some((line) => line.includes('\t'))
    ? '\t'
    : lines.some((line) => line.includes(';'))
      ? ';'
      : ',';
  const cells = lines.map((line) =>
    line.split(splitter).map((cell) => cell.trim().replace(/^"|"$/gu, '')),
  );
  const amountAt = PASTE_COLUMNS.indexOf('outstandingAmount');
  const first = cells[0] ?? [];
  const header =
    first.length > amountAt &&
    amountOf(first[amountAt]) === null &&
    text(first[amountAt]) !== '';
  const body = header ? cells.slice(1) : cells;
  const rows = body.map((row): PastedRow => {
    const unreadable: string[] = [];
    const values: Record<string, string> = { ...startOf(today) };
    PASTE_COLUMNS.forEach((field, index) => {
      const cell = text(row[index]);
      if (field === 'party' || !cell) return;
      if (field === 'supplierInvoiceDate' && !purchase) return;
      if (field === 'invoiceNumber') values.invoiceNumber = cell;
      else if (field === 'outstandingAmount') {
        const amount = parseAmount(cell);
        if (amount === null) unreadable.push(field);
        else values.outstandingAmount = String(amount);
      } else {
        const day = parseDay(cell);
        if (day === null) unreadable.push(field);
        else values[field] = day;
      }
    });
    return { party: text(row[0]), values, unreadable };
  });
  return { rows, header };
}

/** The first line of a sheet for the template: the names of the columns, split by tabs so a paste into Excel fills them. */
export const templateHeader = (names: readonly string[]): string =>
  names.join('\t');

const norm = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/gu, 'd')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();

/** The choice whose code or name is what the sheet said (accents and case aside), or none when no choice or more than one is. */
export function matchParty(
  said: string,
  options: readonly {
    readonly id: string;
    readonly code?: string | null;
    readonly name: string;
  }[],
): string | undefined {
  const wanted = norm(said);
  const hits = options.filter(
    (option) =>
      norm(option.name) === wanted || norm(option.code ?? '') === wanted,
  );
  return hits.length === 1 ? hits[0]?.id : undefined;
}

export interface OpeningBody {
  readonly invoiceType: InvoiceType;
  readonly createMissingParty: boolean;
  readonly costCenter?: string;
  readonly supplierGroup?: string;
  readonly project?: string;
  /** By the `fieldname` of the dimension. */
  readonly dimensions?: Readonly<Record<string, string>>;
  readonly invoices: readonly Record<string, unknown>[];
}

/** A row's cell as the request carries it: nothing when it is empty, so the server's own default applies. */
const given = (value: string | undefined): string | undefined => {
  const cell = text(value);
  return cell || undefined;
};

/** The project and the dimension values a cell source holds, the way the request carries them (`project`, `dimensions` by fieldname). */
function extrasOf(read: (name: string) => string | undefined): {
  project?: string;
  dimensions?: Record<string, string>;
} {
  const project = given(read('project'));
  const dimensions = Object.fromEntries(
    knownDimensionFieldnames().flatMap((name) => {
      const value = given(read(name));
      return value ? [[name, value] as const] : [];
    }),
  );
  return {
    ...(project ? { project } : {}),
    ...(Object.keys(dimensions).length ? { dimensions } : {}),
  };
}

/** The request of `POST /accounting/openingInvoices`; a row nothing was typed in is not sent. */
export function bodyOf(head: Head, rows: readonly LineDraft[]): OpeningBody {
  const purchase = head.invoiceType === 'purchase';
  return {
    invoiceType: head.invoiceType,
    createMissingParty: head.createMissingParty,
    ...(given(head.costCenter) ? { costCenter: head.costCenter } : {}),
    ...(head.createMissingParty && purchase && given(head.supplierGroup)
      ? { supplierGroup: head.supplierGroup }
      : {}),
    ...extrasOf((name) => head.extra?.[name]),
    invoices: rows.map((row) => {
      const v = row.values;
      const amount = amountOf(v.outstandingAmount);
      const qty = amountOf(v.qty);
      const party = given(v.party);
      const partyName = given(v.partyName);
      return {
        ...(head.createMissingParty
          ? partyName
            ? { partyName }
            : {}
          : party
            ? { party }
            : {}),
        ...(given(v.invoiceNumber)
          ? { invoiceNumber: given(v.invoiceNumber) }
          : {}),
        ...(given(v.postingDate) ? { postingDate: given(v.postingDate) } : {}),
        ...(given(v.dueDate) ? { dueDate: given(v.dueDate) } : {}),
        ...(amount !== null ? { outstandingAmount: amount } : {}),
        ...(qty !== null ? { qty } : {}),
        ...(given(v.itemName) ? { itemName: given(v.itemName) } : {}),
        ...(given(v.temporaryOpeningAccount)
          ? { temporaryOpeningAccount: given(v.temporaryOpeningAccount) }
          : {}),
        ...(given(v.costCenter) ? { costCenter: given(v.costCenter) } : {}),
        ...(purchase && given(v.supplierInvoiceDate)
          ? { supplierInvoiceDate: given(v.supplierInvoiceDate) }
          : {}),
        ...extrasOf((name) => v[name]),
      };
    }),
  };
}

/** What the server says of one row. */
export interface RowResult {
  readonly row: number;
  readonly ok: boolean;
  readonly id?: string;
  readonly number?: string | null;
  readonly reason?: string;
  readonly message?: string;
  readonly location?: { readonly field: string };
}

export interface Created {
  readonly row: number;
  readonly id: string;
  readonly number: string | null;
  readonly kind: InvoiceType;
  /** What the row owed, so the list can say it after the row has left the table. */
  readonly amount: number | null;
}

export interface Failed {
  readonly row: number;
  readonly key: string;
  readonly reason: string;
  readonly message: string;
  readonly field: string | undefined;
}

/**
 * The table after an answer: rows that were made leave it, the rest stay with their problems on their cells. `sent` is the rows
 * as they were sent, in the order of the request, so the row numbers of the answer (1 for the first) find them again.
 */
export function settle(
  sent: readonly LineDraft[],
  results: readonly RowResult[],
  kind: InvoiceType,
): {
  readonly remaining: readonly LineDraft[];
  readonly created: readonly Created[];
  readonly failed: readonly Failed[];
} {
  const byRow = new Map(results.map((result) => [result.row, result] as const));
  const remaining: LineDraft[] = [];
  const created: Created[] = [];
  const failed: Failed[] = [];
  sent.forEach((row, index) => {
    const result = byRow.get(index + 1);
    if (result?.ok && result.id) {
      created.push({
        row: index + 1,
        id: result.id,
        number: result.number ?? null,
        kind,
        amount: amountOf(row.values.outstandingAmount),
      });
      return;
    }
    remaining.push(row);
    if (result)
      failed.push({
        row: index + 1,
        key: row.key,
        reason: result.reason ?? 'ACCOUNTING_OPENING_ROW_FAILED',
        message: result.message ?? '',
        field: cellOf(result.location?.field),
      });
  });
  return { remaining, created, failed };
}

/** The cell of a row a server field points at (`lines.invoices.2.outstandingAmount` or `party`), when it is one of ours. */
export function cellOf(field: string | undefined): string | undefined {
  if (!field) return undefined;
  const last = field.split('.').pop() ?? '';
  const known: Readonly<Record<string, string>> = {
    party: 'party',
    partyName: 'partyName',
    outstandingAmount: 'outstandingAmount',
    postingDate: 'postingDate',
    dueDate: 'dueDate',
    invoiceNumber: 'invoiceNumber',
    temporaryOpeningAccount: 'temporaryOpeningAccount',
    costCenter: 'costCenter',
    qty: 'qty',
    itemName: 'itemName',
    supplierInvoiceDate: 'supplierInvoiceDate',
    billDate: 'supplierInvoiceDate',
    incomeAccount: 'temporaryOpeningAccount',
    expenseAccount: 'temporaryOpeningAccount',
  };
  return known[last];
}

/** The rows with something typed in, which are the rows that count. */
export const filledRows = (rows: readonly LineDraft[]): readonly LineDraft[] =>
  rows.filter((row) => !isBlankLine(row) && !isOnlyDefaults(row));

/** A row that holds nothing but the day and the quantity a new row starts with is a row nobody typed in. */
function isOnlyDefaults(row: LineDraft): boolean {
  return Object.entries(row.values).every(
    ([field, value]) =>
      !text(value) || ['postingDate', 'dueDate', 'qty'].includes(field),
  );
}

/** What a typed row still lacks: the party (its name when the tool makes the missing ones) and a figure that is not 0 (7.2: `party`, `outstanding_amount`). */
export type Missing = 'party' | 'amount';

export function missingOf(
  row: LineDraft,
  createMissingParty: boolean,
): readonly Missing[] {
  const v = row.values;
  const out: Missing[] = [];
  if (!text(createMissingParty ? v.partyName : v.party)) out.push('party');
  const amount = amountOf(v.outstandingAmount);
  if (amount === null || amount === 0) out.push('amount');
  return out;
}

export function totalOf(rows: readonly LineDraft[]): number {
  return (
    Math.round(
      rows.reduce(
        (sum, row) => sum + (amountOf(row.values.outstandingAmount) ?? 0),
        0,
      ) * 1e6,
    ) / 1e6
  );
}

/** What the table says in its foot: the count and the sum. */
export const spec = (
  type: InvoiceType,
  today: string,
  footer: LinesSpec['footer'],
): LinesSpec => ({
  tableFrom: 760,
  collapse: false,
  rowSlot: 'opening-row',
  quickRemove: true,
  dashWhenHidden: false,
  enterField: 'outstandingAmount',
  newLine: () => startOf(today),
  source: (field) => sourceOf(type, field),
  pickQuery: { temporaryOpeningAccount: { accountType: 'temporary' } },
  cells: [
    {
      fields: ['party', 'partyName'],
      width: 'minmax(0,1.5fr)',
      need: 14,
      main: true,
    },
    { fields: ['invoiceNumber'], width: 'minmax(0,1fr)', need: 9, main: true },
    { fields: ['postingDate'], width: '9.5rem', need: 9.5, drop: 2 },
    { fields: ['dueDate'], width: '9.5rem', need: 9.5, drop: 3 },
    {
      fields: ['outstandingAmount'],
      width: '10rem',
      need: 10,
      unit: () => 'money',
      noSuffix: true,
      main: true,
      heading: 'accountingOpening.fields.outstandingAmountHeading',
    },
    ...(type === 'purchase'
      ? [
          {
            fields: ['supplierInvoiceDate'],
            width: '9.5rem',
            need: 9.5,
            drop: 1,
          },
        ]
      : []),
    { fields: ['temporaryOpeningAccount'] },
    { fields: ['itemName'] },
    { fields: ['qty'] },
    { fields: ['costCenter'] },
  ],
  footer,
});
