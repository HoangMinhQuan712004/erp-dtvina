import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  camelField,
  fromErpnext,
  ACCOUNT_TYPE_NAMES,
  MANDATORY_ACCOUNT_TYPES,
  REQUIRED_ROOT_TYPES,
  ROOT_TYPE_NAMES,
  ROOT_TYPES,
} from './constants.js';
import { parseChartMasters, type ChartMasters } from './chart-masters.js';
import { AccountingError } from './errors.js';
import { parseTaxSeed, type TaxSeed } from './taxes-setup.js';
import { normalizeSearch } from '../documents/search.js';

/**
 * A chart of accounts, as ERPNext reads one (accounts/doctype/account/chart_of_accounts/chart_of_accounts.py and
 * chart_of_accounts_importer.py): a tree of nodes, from a template file shipped with the app or from a CSV or Excel file
 * of the importer's eight columns. This file turns either into the same {@link ChartNode} tree and checks it; the load is
 * `service.ts`.
 */

export interface ChartNode {
  /** The account's name (`account_name`), without its number. */
  readonly name: string;
  readonly accountNumber: string | null;
  /** The stored key of the account type (`costOfGoodsSold`), or null. */
  readonly accountType: string | null;
  /** The stored key of the root type (`asset`): of the root, and the root's for every account below it. */
  readonly rootType: string;
  readonly isGroup: boolean;
  readonly taxRate: number | null;
  readonly accountCurrency: string | null;
  /** The report category (`account_category`, gd2-bao-cao.md 6.6) the file gives; the chart loader writes it on the account. */
  readonly accountCategory?: string | null;
  /** `balance_must_be` ('debit' | 'credit'): the side the circular's "kết cấu và nội dung phản ánh" gives the account's balance; posting refuses the other side. */
  readonly balanceMustBe?: string | null;
  readonly children: readonly ChartNode[];
}

/** A template shipped with the app: `<key>.json` in `charts/`, with its `<key>.defaults.json` beside it. */
export interface ChartTemplate {
  /** The file's name without `.json`: what the company's `chartOfAccounts` holds. */
  readonly key: string;
  /** The chart's `name`, as the picker shows it. */
  readonly name: string;
  readonly countryCode: string | null;
  readonly tree: readonly ChartNode[];
  /** `<Company column>` → account number, from `<key>.defaults.json` (`camelCase` columns; ERPNext fieldnames are taken too). */
  readonly defaults: Readonly<Record<string, string>>;
  /** The tax templates made with the chart, from `<key>.taxes.json` (taxes-setup.ts). */
  readonly taxes?: TaxSeed;
  /** The catalog rows tied to accounts, from `<key>.masters.json` (chart-masters.ts); absent when the file is. */
  readonly masters?: ChartMasters;
}

/** chart_of_accounts.py 287 to 297 `get_chart_metadata_fields`: the keys of a node that are not children. */
const METADATA = new Set([
  'account_name',
  'account_number',
  'account_type',
  'account_category',
  'balance_must_be',
  'root_type',
  'is_group',
  'tax_rate',
  'account_currency',
]);

/** Where the shipped charts are (`server/accounting/charts`, which the build carries next to this file). */
export function chartsDirectory(): string {
  const beside = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    'charts',
  );
  if (existsSync(beside)) return beside;
  return path.join(process.cwd(), 'server', 'accounting', 'charts');
}

const cstr = (value: unknown): string =>
  typeof value === 'string'
    ? value.trim()
    : typeof value === 'number'
      ? String(value)
      : '';

const truthy = (value: unknown): boolean =>
  value === true ||
  value === 1 ||
  (typeof value === 'string' &&
    ['1', 'true', 'yes'].includes(value.toLowerCase()));

/** unidecode of chart_of_accounts.py 77 to 85: the name as two accounts compare it when one must be given a suffix. */
const folded = (text: string): string => normalizeSearch(text);

/** chart_of_accounts.py 89 to 97 `identify_is_group`. */
function identifyIsGroup(child: Record<string, unknown>): boolean {
  if (truthy(child.is_group)) return true;
  return Object.keys(child).some((key) => !METADATA.has(key));
}

const fail = (
  reason: 'ACCOUNTING_CHART_FILE' | 'ACCOUNTING_CHART_ROW',
  message: string,
): never => {
  throw new AccountingError(reason, message);
};

/**
 * `create_charts` (chart_of_accounts.py 14 to 74) on the template's `tree`: every key that is not metadata is a child
 * account; a root takes its `root_type` from itself and its children from it; a group is a node with children
 * (`identify_is_group`) or one that says so; a name used twice gets a count after it (`add_suffix_if_duplicate`).
 */
export function chartFromTree(tree: unknown): ChartNode[] {
  if (!tree || typeof tree !== 'object' || Array.isArray(tree))
    return fail('ACCOUNTING_CHART_FILE', 'The chart has no `tree`.');
  const used: string[] = [];
  const build = (
    children: Record<string, unknown>,
    rootType: string | null,
    isRoot: boolean,
  ): ChartNode[] => {
    const nodes: ChartNode[] = [];
    for (const [key, raw] of Object.entries(children)) {
      if (METADATA.has(key)) continue;
      const child = (raw && typeof raw === 'object' ? raw : {}) as Record<
        string,
        unknown
      >;
      let kind = rootType;
      if (isRoot) {
        const given = fromErpnext(cstr(child.root_type), ROOT_TYPE_NAMES);
        if (!given)
          return fail(
            'ACCOUNTING_CHART_ROW',
            `The root account ${key} needs a root type (Asset, Liability, Income, Expense or Equity).`,
          );
        kind = given;
      }
      const number = cstr(child.account_number);
      const lowered = folded(
        number
          ? `${number} - ${key.trim().toLowerCase()}`
          : key.trim().toLowerCase(),
      );
      let name = key;
      if (used.includes(lowered))
        name = `${key} ${used.filter((item) => item === lowered).length}`;
      used.push(lowered);
      const typeName = cstr(child.account_type);
      const accountType = typeName
        ? fromErpnext(typeName, ACCOUNT_TYPE_NAMES)
        : undefined;
      if (typeName && !accountType)
        return fail(
          'ACCOUNTING_CHART_ROW',
          `${key}: ${typeName} is not an account type.`,
        );
      const rate = child.tax_rate;
      const kids = build(child, kind, false);
      nodes.push({
        name,
        accountNumber: number || null,
        accountType: accountType ?? null,
        rootType: kind!,
        // The root of a chart is a group whatever it says (account.py 264 to 271 asks it of a root).
        isGroup: isRoot ? true : identifyIsGroup(child),
        taxRate:
          rate === null || rate === undefined || rate === ''
            ? null
            : Number(rate),
        accountCurrency: cstr(child.account_currency) || null,
        accountCategory: cstr(child.account_category) || null,
        balanceMustBe: balanceOf(child.balance_must_be),
        children: kids,
      });
    }
    return nodes;
  };
  return build(tree as Record<string, unknown>, null, true);
}

/** The stored key of a `balance_must_be` cell ('Debit' → 'debit'), or null when the file gives none. */
function balanceOf(value: unknown): string | null {
  const text = cstr(value).trim().toLowerCase();
  if (!text) return null;
  if (text !== 'debit' && text !== 'credit')
    throw new Error(`balance_must_be must be Debit or Credit, not "${text}".`);
  return text;
}

/** A chart's own file: `<key>.json`, not its `<key>.defaults.json`, `<key>.taxes.json` or `<key>.masters.json`. */
const isChartFile = (file: string): boolean =>
  file.endsWith('.json') &&
  !file.endsWith('.defaults.json') &&
  !file.endsWith('.taxes.json') &&
  !file.endsWith('.masters.json');

/** The keys of the charts in a directory, from the file names alone (no file is read). */
export function listChartKeys(directory = chartsDirectory()): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .sort()
    .filter((file) => isChartFile(file))
    .map((file) => file.slice(0, -'.json'.length));
}

/** Every file `*.json` of the charts directory that is not a defaults file, as a template. */
export function listChartTemplates(
  directory = chartsDirectory(),
): ChartTemplate[] {
  if (!existsSync(directory)) return [];
  const templates: ChartTemplate[] = [];
  for (const file of readdirSync(directory).sort()) {
    if (!isChartFile(file)) continue;
    const key = file.slice(0, -'.json'.length);
    const content = JSON.parse(
      readFileSync(path.join(directory, file), 'utf8'),
    ) as {
      name?: string;
      country_code?: string;
      disabled?: string;
      tree?: unknown;
    };
    // chart_of_accounts.py 123 to 124 (`get_charts_for_country`): a chart marked disabled is not offered.
    if (content.disabled === 'Yes') continue;
    const defaultsFile = path.join(directory, `${key}.defaults.json`);
    const defaults: Record<string, string> = {};
    if (existsSync(defaultsFile)) {
      const raw = JSON.parse(readFileSync(defaultsFile, 'utf8')) as Record<
        string,
        unknown
      >;
      for (const [field, number] of Object.entries(raw))
        if (cstr(number)) defaults[camelField(field)] = cstr(number);
    }
    const taxesFile = path.join(directory, `${key}.taxes.json`);
    const mastersFile = path.join(directory, `${key}.masters.json`);
    templates.push({
      key,
      name: content.name ?? key,
      countryCode: content.country_code ?? null,
      tree: chartFromTree(content.tree),
      defaults,
      taxes: existsSync(taxesFile)
        ? parseTaxSeed(JSON.parse(readFileSync(taxesFile, 'utf8')))
        : undefined,
      masters: existsSync(mastersFile)
        ? parseChartMasters(JSON.parse(readFileSync(mastersFile, 'utf8')))
        : undefined,
    });
  }
  return templates;
}

// -------------------------------------------------------------------------------------------------------- CSV and Excel

/** chart_of_accounts_importer.py 154 to 157 `get_template`: the eight columns of the importer, in order. */
export const IMPORT_COLUMNS = [
  'Account Name',
  'Parent Account',
  'Account Number',
  'Parent Account Number',
  'Is Group',
  'Account Type',
  'Root Type',
  'Account Currency',
] as const;

/** RFC 4180 as the importer's `csv.reader` reads it: quoted fields, doubled quotes, any line ending. */
export function parseCsv(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const text = content.replace(/^\uFEFF/u, '');
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += char;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * The rows of an importer file as `build_forest` reads them (chart_of_accounts_importer.py 168 to 192
 * `generate_data_from_rows`): blank rows dropped, and every row exactly eight columns, the header included.
 */
export function chartFromRows(
  allRows: readonly (readonly unknown[])[],
): ChartNode[] {
  const rows = allRows
    .map((row) => row.map(cstr))
    .filter((row) => row.some((value) => value !== ''));
  if (!rows.length)
    return fail('ACCOUNTING_CHART_FILE', 'No data found: the file is blank.');
  if (rows.some((row) => row.length !== 8))
    throw new AccountingError(
      'ACCOUNTING_CHART_FILE',
      'The columns are not those of the template: compare the file with the standard template.',
    );
  const data = rows.slice(1);
  if (!data.length)
    return fail(
      'ACCOUNTING_CHART_FILE',
      'No data found: the file has a header only.',
    );

  // `build_forest` (chart_of_accounts_importer.py 262 to 358): an account is known by `number - name` when it has a number,
  // and its parent by the parent's number and name.
  interface Entry {
    readonly key: string;
    readonly name: string;
    readonly parentKey: string | null;
    readonly accountNumber: string | null;
    readonly isGroup: boolean;
    readonly accountType: string | null;
    readonly rootType: string | null;
    readonly accountCurrency: string | null;
    readonly line: number;
  }
  const entries: Entry[] = [];
  const byKey = new Map<string, Entry>();
  const errors: string[] = [];
  data.forEach((row, index) => {
    const [name, parent, number, parentNumber, group, type, root, currency] =
      row as [string, string, string, string, string, string, string, string];
    const line = index + 2;
    if (!name) errors.push(`Row ${line}: Please enter Account Name`);
    const key = number ? `${number} - ${name}` : name;
    const parentKey = parent
      ? parentNumber
        ? `${parentNumber} - ${parent}`
        : parent
      : null;
    if (byKey.has(key))
      errors.push(
        `Row ${line}: Account ${key} is duplicated. Use a different name or account number`,
      );
    const accountType = type
      ? fromErpnext(type, ACCOUNT_TYPE_NAMES)
      : undefined;
    if (type && !accountType)
      errors.push(`Row ${line}: ${type} is not an account type`);
    const rootType = root ? fromErpnext(root, ROOT_TYPE_NAMES) : undefined;
    if (root && !rootType)
      errors.push(`Row ${line}: ${root} is not a root type`);
    const entry: Entry = {
      key,
      name,
      parentKey,
      accountNumber: number || null,
      isGroup: Number.parseInt(group, 10) === 1,
      accountType: accountType ?? null,
      rootType: rootType ?? null,
      accountCurrency: currency || null,
      line,
    };
    entries.push(entry);
    byKey.set(key, entry);
  });
  if (errors.length) return fail('ACCOUNTING_CHART_ROW', errors.join('\n'));

  // validate_root (chart_of_accounts_importer.py 394 to 424): every root has one of the five root types, and all five exist.
  const roots = entries.filter((entry) => !entry.parentKey);
  const rootErrors: string[] = [];
  for (const root of roots)
    if (!root.rootType)
      rootErrors.push(`Please enter Root Type for account- ${root.name}`);
  if (rootErrors.length)
    return fail('ACCOUNTING_CHART_ROW', rootErrors.join('\n'));
  const have = new Set(roots.map((root) => root.rootType));
  const missing = REQUIRED_ROOT_TYPES.filter((type) => !have.has(type));
  if (missing.length)
    throw new AccountingError(
      'ACCOUNTING_CHART_MISSING_ROOT',
      `Please add Root Account for - ${missing.join(' , ')}`,
      undefined,
      { missing },
    );

  // The parents must be in the file and must not loop (`return_parent`, 300 to 317).
  for (const entry of entries) {
    const seen = new Set<string>([entry.key]);
    let at: Entry = entry;
    while (at.parentKey) {
      const parent = byKey.get(at.parentKey);
      if (!parent)
        return fail(
          'ACCOUNTING_CHART_ROW',
          `The parent account ${at.parentKey} does not exist in the uploaded template`,
        );
      if (seen.has(parent.key))
        return fail(
          'ACCOUNTING_CHART_ROW',
          `Circular reference found for account ${entry.key}`,
        );
      seen.add(parent.key);
      at = parent;
    }
  }

  const children = new Map<string | null, Entry[]>();
  for (const entry of entries) {
    const list = children.get(entry.parentKey) ?? [];
    list.push(entry);
    children.set(entry.parentKey, list);
  }
  const build = (
    parentKey: string | null,
    rootType: string | null,
  ): ChartNode[] =>
    (children.get(parentKey) ?? []).map((entry): ChartNode => {
      const kind = parentKey === null ? entry.rootType! : rootType!;
      const kids = build(entry.key, kind);
      return {
        name: entry.name,
        accountNumber: entry.accountNumber,
        accountType: entry.accountType,
        rootType: kind,
        // An account that others name as their parent is a group (`validate_accounts`, 380 to 384); the root always is.
        isGroup: parentKey === null || entry.isGroup || kids.length > 0,
        taxRate: null,
        accountCurrency: entry.accountCurrency,
        children: kids,
      };
    });
  return build(null, null);
}

/**
 * The first sheet of an Excel file as rows of text (chart_of_accounts_importer.py `read_xlsx_file_from_attached_file`).
 * Every row is the width of the template, eight, unless a cell beyond the eighth holds something: then the row is longer
 * and `chartFromRows` refuses the file as it refuses a CSV of the wrong width.
 */
export async function rowsOfWorkbook(content: Uint8Array): Promise<string[][]> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(content as unknown as ArrayBuffer);
  } catch {
    return fail('ACCOUNTING_CHART_FILE', 'The file is not an Excel workbook.');
  }
  const sheet = workbook.worksheets[0];
  if (!sheet)
    return fail(
      'ACCOUNTING_CHART_FILE',
      'No data found: the workbook is blank.',
    );
  const width = Math.max(8, sheet.columnCount);
  const rows: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const cells: string[] = [];
    for (let column = 1; column <= width; column += 1)
      cells.push(cstr(row.getCell(column).text));
    while (cells.length > 8 && cells.at(-1) === '') cells.pop();
    rows.push(cells);
  });
  return rows;
}

// ---------------------------------------------------------------------------------------------------------------- checks

/** Every node of a tree, depth first, the order the rows get their `lft`. */
export function flatten(tree: readonly ChartNode[]): ChartNode[] {
  return tree.flatMap((node) => [node, ...flatten(node.children)]);
}

/**
 * The checks of the importer on the whole chart (chart_of_accounts_importer.py 394 to 435 and 440 to 458): all five root
 * types are there, and an account has each type `get_mandatory_account_types` asks for. A chart from a file shipped
 * with the app meets them too: ERPNext does not ask it, erp2 asks every chart.
 */
export function assertChartComplete(tree: readonly ChartNode[]): void {
  const roots = new Set(tree.map((root) => root.rootType));
  const missingRoots = REQUIRED_ROOT_TYPES.filter((type) => !roots.has(type));
  if (missingRoots.length)
    throw new AccountingError(
      'ACCOUNTING_CHART_MISSING_ROOT',
      `Please add Root Account for - ${missingRoots.join(' , ')}`,
      undefined,
      { missing: missingRoots },
    );
  const types = new Set(flatten(tree).map((node) => node.accountType));
  const missing = MANDATORY_ACCOUNT_TYPES.filter(
    (item) => !types.has(item.accountType),
  ).map((item) => item.accountType);
  if (missing.length)
    throw new AccountingError(
      'ACCOUNTING_CHART_MISSING_TYPES',
      `Please add accounts for the following Account Types: ${missing.join(', ')}`,
      undefined,
      { missing },
    );
  for (const node of flatten(tree))
    if (!ROOT_TYPES.includes(node.rootType))
      fail('ACCOUNTING_CHART_ROW', `${node.name}: unknown root type`);
}
