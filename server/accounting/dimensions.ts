import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from './errors.js';
import { numberOf } from './posting-math.js';
import {
  NO_GUARDS,
  type GuardContext,
  type LedgerLine,
  type PostingGuards,
} from './posting-types.js';
import { flag, text } from './records.js';
import { memoizePerRequest } from '../telemetry/request-store.js';

/**
 * Accounting dimensions in the posting path (docs/design/accounting-fields/gd2-so-ky-chieu.md 2.1 to 2.5, 11.2). ERPNext adds one
 * column to the doctypes of `accounting_dimension_doctypes` for each dimension, without limit; so does erp2: a dimension is a row of
 * `accountingDimensions` whose `fieldname` is the column it adds to the ledger and to every voucher table (`dimension-schema.ts`).
 * Everything below reads the rows each time it runs, in a fixed number of statements, so a change of a dimension needs no cache to
 * forget and no second process to tell.
 *
 * - {@link createDimensionGuards} fills two slots of `PostingGuards`: step 2 `make_acc_dimensions_offsetting_entry`
 *   (`general_ledger.py:77-138`) and step 9 `validate_allowed_dimensions` (`services/gl_validator.py:152-187`) with
 *   `validate_dimensions_for_pl_and_bs` (`gl_entry.py:189-217`).
 * - {@link roundOffDimensions}: `update_accounting_dimensions` of `make_round_off_gle` (`general_ledger.py:583-611`).
 */

export const DIMENSIONS_TABLE = 'accountingDimensions';
export const DIMENSION_DEFAULTS_TABLE = 'accountingDimensionDefaults';
export const FILTERS_TABLE = 'accountingDimensionFilters';
export const FILTER_ACCOUNTS_TABLE = 'accountingDimensionFilterAccounts';
export const FILTER_VALUES_TABLE = 'accountingDimensionFilterValues';

type Row = Record<string, unknown>;

/** What a dimension holds for the company (the one `accounting_dimension_detail` row). */
export interface DimensionDefaults {
  readonly defaultDimension: string | null;
  readonly mandatoryForBs: boolean;
  readonly mandatoryForPl: boolean;
  readonly automaticallyPostBalancingAccountingEntry: boolean;
  readonly offsettingAccount: string | null;
}

export interface DimensionInfo {
  readonly id: string;
  /** The column of the ledger and of every voucher table (`get_dimension_fieldname`). */
  readonly fieldname: string;
  /** ERPNext's `label`, the record's name. */
  readonly label: string;
  /** The catalog the values are records of. */
  readonly documentType: string;
  /** ERPNext's `disabled` the other way round. */
  readonly active: boolean;
  readonly defaults: DimensionDefaults | null;
}

const DIMENSIONS_MEMO_KEY = 'erp2.accounting.dimensions';

/**
 * {@link readDimensions}, read once per request, for the checks and the posting of a voucher write (a submit asked for
 * the dimensions three times; perf-server.md, "Đợt 4"). Nothing in such a write changes a dimension. The code that
 * saves a dimension (its catalog hooks, `dimension-rules.ts`) keeps reading through {@link readDimensions}. Outside a
 * request (a job) every call reads. The list is shared: do not change it.
 */
export function readDimensionsInRequest(
  connection: DatabaseConnection,
): Promise<DimensionInfo[]> {
  return memoizePerRequest(DIMENSIONS_MEMO_KEY, () => readDimensions(connection));
}

/** Every dimension (disabled ones too), with its defaults for the company, in the order they were made. Two statements. */
export async function readDimensions(
  connection: DatabaseConnection,
): Promise<DimensionInfo[]> {
  const rows = await connection.query
    .selectFrom(DIMENSIONS_TABLE)
    .select(['id', 'fieldname', 'name', 'documentType', 'active'])
    .orderBy('createdAt')
    .orderBy('id')
    .execute<Row>();
  if (!rows.length) return [];
  const defaults = await connection.query
    .selectFrom(DIMENSION_DEFAULTS_TABLE)
    .select([
      'documentId',
      'defaultDimension',
      'mandatoryForBs',
      'mandatoryForPl',
      'automaticallyPostBalancingAccountingEntry',
      'offsettingAccount',
    ])
    .where(
      'documentId',
      'in',
      rows.map((row) => String(row.id)),
    )
    .orderBy('sort')
    .execute<Row>();
  const byDimension = new Map<string, Row>();
  // One company: the first row is the row (the rule refuses a second one).
  for (const row of defaults)
    if (!byDimension.has(String(row.documentId)))
      byDimension.set(String(row.documentId), row);
  return rows.map((row): DimensionInfo => {
    const detail = byDimension.get(String(row.id));
    return {
      id: String(row.id),
      fieldname: String(row.fieldname),
      label: String(row.name),
      documentType: String(row.documentType),
      active: flag(row.active),
      defaults: detail
        ? {
            defaultDimension: text(detail.defaultDimension),
            mandatoryForBs: flag(detail.mandatoryForBs),
            mandatoryForPl: flag(detail.mandatoryForPl),
            automaticallyPostBalancingAccountingEntry: flag(
              detail.automaticallyPostBalancingAccountingEntry,
            ),
            offsettingAccount: text(detail.offsettingAccount),
          }
        : null,
    };
  });
}

/** `get_accounting_dimensions()`: the dimensions that are not disabled. */
export const activeOf = (
  dimensions: readonly DimensionInfo[],
): DimensionInfo[] => dimensions.filter((dimension) => dimension.active);

/** The value of the ledger column a dimension filter names (`costCenter`, `project` or `dimension1..5`) on one line. */
export function lineValue(line: LedgerLine, fieldname: string): string | null {
  if (fieldname === 'costCenter') return line.costCenter;
  if (fieldname === 'project') return line.project;
  return line.dimensions[fieldname] ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// The filters

/** One (column, account) entry of ERPNext's `dimension_filter_map`. */
export interface FilterEntry {
  readonly isMandatory: boolean;
  readonly allow: boolean;
  readonly values: ReadonlySet<string>;
}

/**
 * `get_dimension_filter_map` (`accounting_dimension_filter.py:72-106`): the filters that are not disabled, by (column, account).
 * Three statements, whatever the number of filters.
 */
export async function readFilterMap(
  connection: DatabaseConnection,
): Promise<Map<string, FilterEntry>> {
  const map = new Map<string, FilterEntry>();
  const filters = await connection.query
    .selectFrom(FILTERS_TABLE)
    .select(['id', 'fieldname', 'allowOrRestrict'])
    .where('active', '=', true)
    .execute<Row>();
  if (!filters.length) return map;
  const ids = filters.map((row) => String(row.id));
  const accounts = await connection.query
    .selectFrom(FILTER_ACCOUNTS_TABLE)
    .select(['documentId', 'account', 'isMandatory'])
    .where('documentId', 'in', ids)
    .orderBy('sort')
    .execute<Row>();
  const values = await connection.query
    .selectFrom(FILTER_VALUES_TABLE)
    .select(['documentId', 'dimensionValue'])
    .where('documentId', 'in', ids)
    .orderBy('sort')
    .execute<Row>();
  const valuesOf = new Map<string, Set<string>>();
  for (const row of values) {
    const set = valuesOf.get(String(row.documentId)) ?? new Set<string>();
    set.add(String(row.dimensionValue));
    valuesOf.set(String(row.documentId), set);
  }
  const filterOf = new Map(filters.map((row) => [String(row.id), row]));
  for (const row of accounts) {
    const filter = filterOf.get(String(row.documentId));
    const fieldname = text(filter?.fieldname);
    if (!filter || !fieldname) continue;
    const key = `${fieldname}\u0000${String(row.account)}`;
    // `build_map` keeps the first row it meets for a (column, account).
    if (!map.has(key))
      map.set(key, {
        isMandatory: flag(row.isMandatory),
        allow: text(filter.allowOrRestrict) !== 'restrict',
        values: valuesOf.get(String(filter.id)) ?? new Set<string>(),
      });
  }
  return map;
}

// ---------------------------------------------------------------------------------------------------------------------
// Step 2: the offsetting entries

/**
 * `make_acc_dimensions_offsetting_entry` (`general_ledger.py:77-138`). For each dimension that is not disabled and whose company
 * row asks for it (`automatically_post_balancing_accounting_entry`), when the voucher holds MORE THAN ONE value of it (`None` is a
 * value, as in `set(entry.get(fieldname))`), every line of the voucher gets one offsetting line per such dimension: the same line
 * with Nợ and Có swapped, the amount divided by the number of such dimensions, on the offsetting account, with no party and no
 * `against_voucher`. The offsetting line keeps the dimensions of the line it offsets, so each value of the dimension balances by
 * itself.
 *
 * ERPNext copies the whole line and updates only the account-currency pair; the transaction-currency pair stays at the amounts of
 * the original line, which one currency makes wrong, so here it follows the swap.
 */
export async function offsetDimensions(
  connection: DatabaseConnection,
  lines: LedgerLine[],
): Promise<LedgerLine[]> {
  if (!lines.length) return lines;
  const dimensions = activeOf(await readDimensionsInRequest(connection)).filter(
    (dimension) =>
      dimension.defaults?.automaticallyPostBalancingAccountingEntry &&
      dimension.defaults.offsettingAccount,
  );
  const counted = dimensions.filter((dimension) => {
    const values = new Set<string | null>(
      lines.map((line) => line.dimensions[dimension.fieldname] ?? null),
    );
    return values.size > 1;
  });
  if (!counted.length) return lines;
  const accounts = await connection.query
    .selectFrom('accounts')
    .select(['id', 'accountCurrency'])
    .where(
      'id',
      'in',
      counted.map((dimension) => dimension.defaults!.offsettingAccount!),
    )
    .execute<Row>();
  const currencyOf = new Map(
    accounts.map((row) => [String(row.id), text(row.accountCurrency)]),
  );
  const count = counted.length;
  const offsetting: LedgerLine[] = [];
  for (const line of lines)
    for (const dimension of counted) {
      const account = dimension.defaults!.offsettingAccount!;
      const debit = line.credit !== 0 ? numberOf(line.credit) / count : 0;
      const credit = line.debit !== 0 ? numberOf(line.debit) / count : 0;
      offsetting.push({
        ...line,
        dimensions: { ...line.dimensions },
        account,
        debit,
        credit,
        debitInAccountCurrency: debit,
        creditInAccountCurrency: credit,
        debitInTransactionCurrency: debit,
        creditInTransactionCurrency: credit,
        accountCurrency: currencyOf.get(account) ?? line.accountCurrency,
        remarks: `Offsetting for Accounting Dimension - ${dimension.label}`,
        partyType: null,
        party: null,
        againstVoucherType: null,
        againstVoucher: null,
      });
    }
  return [...lines, ...offsetting];
}

// ---------------------------------------------------------------------------------------------------------------------
// Step 9: the dimensions an account requires, and the values it allows

const REPORT_LABEL: Readonly<Record<string, string>> = {
  profitAndLoss: 'Profit and Loss',
  balanceSheet: 'Balance Sheet',
};

/** The label of the column a filter names, for a message (`get_dimension_label`). */
const columnLabel = (
  fieldname: string,
  dimensions: readonly DimensionInfo[],
): string => {
  if (fieldname === 'costCenter') return 'Cost Center';
  if (fieldname === 'project') return 'Project';
  return (
    dimensions.find((dimension) => dimension.fieldname === fieldname)?.label ??
    fieldname
  );
};

/**
 * The cell of the screen a refusal belongs to, so the form shows the message at the line and the cell (documents.md, "A rule's
 * refusal names its reason and its cell"). Only a journal entry's lines are its table's rows one for one; the other vouchers
 * build their ledger lines from items, taxes and the party, so a line there names no row and the refusal stays on the voucher.
 */
const cellOf = (
  context: GuardContext,
  line: LedgerLine,
  fieldname: string,
): string | undefined =>
  context.type === 'journalEntry' && line.sourceLine
    ? `lines.accounts.${line.sourceLine - 1}.${fieldname}`
    : undefined;

/**
 * `validate_allowed_dimensions` then `validate_dimensions_for_pl_and_bs`, line by line as ERPNext meets them (`save_entries`, then
 * the entry's `on_update`): a line on an account named by a filter must have the dimension when the filter says mandatory, and its
 * value must be on the allowed list (`Allow`) or off the restricted one (`Restrict`); a line on a profit and loss (balance sheet)
 * account must have every dimension that is not disabled and is mandatory for profit and loss (balance sheet).
 *
 * `fromRepost`: the second check is not made when a voucher is posted again (`gl_entry.py:94`, `flags.from_repost`); the first one
 * is (`general_ledger.py:402`).
 */
export async function validateDimensionsOf(
  context: GuardContext,
  lines: readonly LedgerLine[],
): Promise<void> {
  if (!lines.length) return;
  const connection = context.connection;
  // One after the other: inside a transaction SQLite has a single connection.
  const all = await readDimensionsInRequest(connection);
  const filters = await readFilterMap(connection);
  const required = activeOf(all).filter(
    (dimension) =>
      dimension.defaults?.mandatoryForBs || dimension.defaults?.mandatoryForPl,
  );
  if (!filters.size && !required.length) return;
  const ids = [...new Set(lines.map((line) => line.account))];
  const accounts = new Map<string, Row>(
    (
      await connection.query
        .selectFrom('accounts')
        .select(['id', 'accountNumber', 'name', 'reportType'])
        .where('id', 'in', ids)
        .execute<Row>()
    ).map((row) => [String(row.id), row]),
  );
  const nameOf = (id: string): string => {
    const row = accounts.get(id);
    const number = text(row?.accountNumber);
    return `${number ? `${number} ` : ''}${text(row?.name) ?? id}`;
  };
  const fieldnames = [
    ...new Set([...filters.keys()].map((key) => key.split('\u0000')[0])),
  ];
  for (const line of lines) {
    for (const fieldname of fieldnames) {
      const entry = filters.get(`${fieldname}\u0000${line.account}`);
      if (!entry) continue;
      const value = lineValue(line, fieldname);
      const label = columnLabel(fieldname, all);
      if (entry.isMandatory && !value)
        throw new AccountingError(
          'ACCOUNTING_DIMENSION_MANDATORY_ACCOUNT',
          `${label} is mandatory for account ${nameOf(line.account)}.`,
          cellOf(context, line, fieldname),
          {
            dimension: fieldname,
            account: line.account,
            line: line.sourceLine,
          },
        );
      if (!value) continue;
      if (entry.allow ? !entry.values.has(value) : entry.values.has(value))
        throw new AccountingError(
          'ACCOUNTING_DIMENSION_VALUE_NOT_ALLOWED',
          `Invalid value ${value} for ${label} against account ${nameOf(line.account)}.`,
          cellOf(context, line, fieldname),
          {
            dimension: fieldname,
            account: line.account,
            value,
            line: line.sourceLine,
          },
        );
    }
    if (context.fromRepost) continue;
    const reportType = text(accounts.get(line.account)?.reportType);
    for (const dimension of required) {
      const needs =
        (reportType === 'profitAndLoss' &&
          dimension.defaults?.mandatoryForPl) ||
        (reportType === 'balanceSheet' && dimension.defaults?.mandatoryForBs);
      if (needs && !line.dimensions[dimension.fieldname])
        throw new AccountingError(
          reportType === 'balanceSheet'
            ? 'ACCOUNTING_DIMENSION_REQUIRED_BS'
            : 'ACCOUNTING_DIMENSION_REQUIRED_PL',
          `Accounting Dimension ${dimension.label} is required for '${REPORT_LABEL[reportType]}' account ${nameOf(line.account)}.`,
          cellOf(context, line, dimension.fieldname),
          {
            dimension: dimension.fieldname,
            account: line.account,
            line: line.sourceLine,
          },
        );
    }
  }
}

/** The guards of the dimensions on top of the ones before them; a slot not named is left as `base` has it. */
export function createDimensionGuards(
  base: PostingGuards = NO_GUARDS,
): PostingGuards {
  return {
    ...base,
    addDimensionOffsetEntries: async (context, lines) =>
      offsetDimensions(
        context.connection,
        await base.addDimensionOffsetEntries(context, lines),
      ),
    validateRequiredDimensions: async (context, lines) => {
      await base.validateRequiredDimensions(context, lines);
      await validateDimensionsOf(context, lines);
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The round-off line

/**
 * `update_accounting_dimensions` (`general_ledger.py:583-611`). The line the path adds to round a voucher off takes the dimensions
 * of the voucher's head when the voucher has them all (every table of B11 but the journal entry's head), else the company's
 * default of each dimension that is mandatory for the account's report type. Only the dimensions that are not disabled.
 */
export async function roundOffDimensions(
  connection: DatabaseConnection,
  record: Readonly<Record<string, unknown>>,
  reportType: string | null,
): Promise<Record<string, string | null>> {
  const active = activeOf(await readDimensions(connection));
  const values: Record<string, string | null> = {};
  if (!active.length) return values;
  // A voucher that has the cell of every dimension (every table of B11 but the journal entry's head) hands its own values over.
  if (active.every((dimension) => dimension.fieldname in record)) {
    for (const dimension of active)
      values[dimension.fieldname] = text(record[dimension.fieldname]);
    return values;
  }
  for (const dimension of active) {
    const defaults = dimension.defaults;
    if (
      defaults?.defaultDimension &&
      ((reportType === 'profitAndLoss' && defaults.mandatoryForPl) ||
        (reportType === 'balanceSheet' && defaults.mandatoryForBs))
    )
      values[dimension.fieldname] = defaults.defaultDimension;
  }
  return values;
}
