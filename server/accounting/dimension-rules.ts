import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentRegistry } from '../documents/registry.js';
import type { DocumentSaveCheck } from '../documents/service.js';
import type { DocumentRuleContext, DocumentRules } from '../documents/rules.js';
import {
  ALLOCATION_TYPE,
  DIMENSION_TYPE,
  FILTER_TYPE,
  PROJECT_TYPE,
} from './dimension-types.js';
import {
  DIMENSIONS_TABLE,
  FILTERS_TABLE,
  FILTER_ACCOUNTS_TABLE,
  activeOf,
  readDimensions,
  type DimensionInfo,
} from './dimensions.js';
import { AccountingError } from './errors.js';
import { GL_TABLE } from './ledger-sql.js';
import { DIMENSION_COLUMNS } from './posting-types.js';
import { dateText, flag, text } from './records.js';

/**
 * The rules of the dimension catalogs (docs/design/accounting-fields/gd2-so-ky-chieu.md 2.2 to 2.6; ERPNext
 * `accounting_dimension.py`, `accounting_dimension_filter.py`, `project.py`).
 */

type Row = Record<string, unknown>;

/**
 * The catalogs a dimension cannot be made of: the accounting ones the books are built on (`accounting_dimension.py:validate_doctype`
 * refuses Account, Cost Center, Project, the dimension itself and the core doctypes) and the filters over them.
 */
export const RESERVED_TYPES: ReadonlySet<string> = new Set([
  'account',
  'costCenter',
  'fiscalYear',
  PROJECT_TYPE,
  DIMENSION_TYPE,
  FILTER_TYPE,
  ALLOCATION_TYPE,
  'accountingPeriod',
]);

const DEFAULTS_LINES = 'defaults';
const FILTER_ACCOUNT_LINES = 'accounts';
const FILTER_VALUE_LINES = 'dimensions';

export interface DimensionRulesDeps {
  readonly registry: DocumentRegistry;
}

/** A catalog a dimension can be made of: one the registry has, that is a catalog, that is not reserved. */
function catalogOf(registry: DocumentRegistry, key: string | null) {
  const type = key ? registry.get(key) : undefined;
  return type && type.kind === 'catalog' && !RESERVED_TYPES.has(type.key)
    ? type
    : undefined;
}

async function recordExists(
  tx: DatabaseConnection,
  collection: string,
  id: string,
): Promise<boolean> {
  const row = await tx.query
    .selectFrom(collection)
    .select(['id'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  return Boolean(row);
}

/** The slot a ledger column of a dimension holds values in, as a ledger query tells: any row with a value in it. */
async function slotHasEntries(
  tx: DatabaseConnection,
  slot: number,
): Promise<boolean> {
  const knex = await tx.client<Knex>();
  const column = DIMENSION_COLUMNS[slot - 1] ?? DIMENSION_COLUMNS[0];
  return Boolean(
    await knex(GL_TABLE).select('id').whereNotNull(column).first(),
  );
}

/** Rules of `accountingDimension`: `validate_doctype`, `validate_document_type_change`, the defaults row, and erp2's slot. */
export function accountingDimensionRules(
  deps: DimensionRulesDeps,
): DocumentRules {
  const checkType = async (
    tx: DatabaseConnection,
    documentType: string | null,
    exceptId: string | null,
  ): Promise<void> => {
    if (!catalogOf(deps.registry, documentType))
      throw new AccountingError(
        'ACCOUNTING_DIMENSION_DOCUMENT_TYPE',
        `A dimension cannot be made of ${documentType ?? ''}: choose a catalog that is not part of the books.`,
        'documentType',
        { documentType },
      );
    const used = (
      await tx.query
        .selectFrom(DIMENSIONS_TABLE)
        .select(['id', 'name'])
        .where('documentType', '=', documentType as string)
        .execute<Row>()
    ).find((row) => String(row.id) !== exceptId);
    if (used)
      throw new AccountingError(
        'ACCOUNTING_DIMENSION_DOCUMENT_TYPE_USED',
        `Accounting Dimension ${String(used.name)} already exists for ${documentType}.`,
        'documentType',
        { dimension: String(used.name) },
      );
  };
  return {
    beforeCreate: async ({ tx }: DocumentRuleContext, values) => {
      if (values.slot !== undefined && values.slot !== null)
        throw new AccountingError(
          'ACCOUNTING_DIMENSION_SLOT_LOCKED',
          'The slot of a dimension is given by the system.',
          'slot',
        );
      await checkType(tx, text(values.documentType), null);
      // The first free slot of the five; a disabled dimension keeps its slot (its values are in the ledger).
      const taken = new Set(
        (await readDimensions(tx)).map((dimension) => dimension.slot),
      );
      const slot = [1, 2, 3, 4, 5].find((candidate) => !taken.has(candidate));
      if (!slot)
        throw new AccountingError(
          'ACCOUNTING_DIMENSION_NO_FREE_SLOT',
          'All five accounting dimension slots are used.',
          'documentType',
        );
      values.slot = slot;
    },
    beforeUpdate: async (_context, { before, values }) => {
      if ('slot' in values && Number(values.slot) !== Number(before.slot))
        throw new AccountingError(
          'ACCOUNTING_DIMENSION_SLOT_LOCKED',
          'The slot of a dimension cannot be changed.',
          'slot',
        );
      delete values.slot;
      if (
        'documentType' in values &&
        text(values.documentType) !== text(before.documentType)
      )
        throw new AccountingError(
          'ACCOUNTING_DIMENSION_DOCUMENT_TYPE_LOCKED',
          'The document type of a dimension cannot be changed once it is created.',
          'documentType',
        );
    },
    lines: async ({ tx }, change) => {
      const rows = change.lines?.[DEFAULTS_LINES];
      if (!rows) return;
      if (rows.length > 1)
        throw new AccountingError(
          'ACCOUNTING_DIMENSION_DEFAULTS_ONE',
          'Only one default row is allowed: the application has one company.',
          DEFAULTS_LINES,
        );
      const [row] = rows;
      if (!row) return;
      if (
        flag(row.automaticallyPostBalancingAccountingEntry) &&
        !text(row.offsettingAccount)
      )
        throw new AccountingError(
          'ACCOUNTING_DIMENSION_OFFSETTING_ACCOUNT_REQUIRED',
          'Offsetting Account is required to post the balancing entry automatically.',
          `${DEFAULTS_LINES}.0.offsettingAccount`,
        );
      const value = text(row.defaultDimension);
      if (value) {
        const documentType =
          text(change.values.documentType) ?? text(change.before?.documentType);
        const catalog = catalogOf(deps.registry, documentType);
        if (!catalog || !(await recordExists(tx, catalog.collection, value)))
          throw new AccountingError(
            'ACCOUNTING_DIMENSION_DEFAULT_VALUE',
            `${value} is not a record of ${documentType ?? ''}.`,
            `${DEFAULTS_LINES}.0.defaultDimension`,
            { value },
          );
      }
    },
    beforeRemove: async ({ tx }, { before }) => {
      // The ledger holds values in the slot: dropping the dimension would leave them with no name.
      if (await slotHasEntries(tx, Number(before.slot)))
        throw new AccountingError(
          'ACCOUNTING_DIMENSION_IN_USE',
          `${String(before.name)} has entries in the ledger: disable it instead.`,
          undefined,
          { dimension: String(before.name) },
        );
    },
  };
}

/** Rules of `accountingDimensionFilter`: `validate_applicable_accounts`, `before_save`, and the fieldname the filter names. */
export function accountingDimensionFilterRules(): DocumentRules {
  const fieldnameOf = async (
    tx: DatabaseConnection,
    dimension: string | null,
  ): Promise<string> => {
    if (dimension === 'costCenter' || dimension === 'project') return dimension;
    const found = (await readDimensions(tx)).find(
      (entry) => entry.documentType === dimension,
    );
    if (!found)
      throw new AccountingError(
        'ACCOUNTING_DIMENSION_FILTER_DIMENSION',
        `${dimension ?? ''} is not an accounting dimension.`,
        'accountingDimension',
        { dimension },
      );
    return found.fieldname;
  };
  const checkAccounts = async (
    tx: DatabaseConnection,
    dimension: string | null,
    id: string | null,
    accounts: readonly Row[] | undefined,
  ): Promise<void> => {
    if (!accounts?.length) return;
    const taken = await tx.query
      .selectFrom(FILTER_ACCOUNTS_TABLE)
      .select(['documentId', 'account'])
      .execute<Row>();
    const others = await tx.query
      .selectFrom(FILTERS_TABLE)
      .select(['id'])
      .where('accountingDimension', '=', dimension as string)
      .execute<Row>();
    const ofDimension = new Set(
      others.map((row) => String(row.id)).filter((other) => other !== id),
    );
    const used = new Set(
      taken
        .filter((row) => ofDimension.has(String(row.documentId)))
        .map((row) => String(row.account)),
    );
    accounts.forEach((row, index) => {
      const account = text(row.account);
      if (account && used.has(account))
        throw new AccountingError(
          'ACCOUNTING_DIMENSION_FILTER_ACCOUNT_USED',
          `Row ${index + 1}: account ${account} is already used by another filter of ${dimension ?? ''}.`,
          `${FILTER_ACCOUNT_LINES}.${index}.account`,
          { account },
        );
    });
  };
  return {
    beforeCreate: async ({ tx }, values) => {
      values.fieldname = await fieldnameOf(
        tx,
        text(values.accountingDimension),
      );
    },
    beforeUpdate: async ({ tx }, { before, values }) => {
      if (
        'accountingDimension' in values &&
        text(values.accountingDimension) !== text(before.accountingDimension)
      )
        values.fieldname = await fieldnameOf(
          tx,
          text(values.accountingDimension),
        );
    },
    lines: async ({ tx }, change) => {
      const merged = { ...(change.before ?? {}), ...change.values };
      await checkAccounts(
        tx,
        text(merged.accountingDimension),
        change.id ?? null,
        change.lines?.[FILTER_ACCOUNT_LINES],
      );
      // `before_save`: a filter that restricts no values holds none.
      if (merged.applyRestrictionOnValues === false)
        change.replaceLines(FILTER_VALUE_LINES, []);
    },
  };
}

/** Rules of `project`: the dates (`project.py` has none; a start after the end is refused here because it can never hold). */
export function projectRules(): DocumentRules {
  const check = (record: Readonly<Record<string, unknown>>): void => {
    const start = dateText(record.expectedStartDate);
    const end = dateText(record.expectedEndDate);
    if (start && end && start > end)
      throw new AccountingError(
        'ACCOUNTING_PROJECT_DATES',
        'Expected End Date cannot be before Expected Start Date.',
        'expectedEndDate',
        { start, end },
      );
  };
  return {
    beforeCreate: async (_context, values) => check(values),
    beforeUpdate: async (_context, { before, values }) =>
      check({ ...before, ...values }),
  };
}

/**
 * The Link check Frappe makes on a dimension cell of a voucher: the value is a record of the catalog its dimension names. ERPNext
 * makes it on the head and on every row of the child tables, because each cell is a Link field of its own table (`validate_links`
 * of `frappe/model/base_document.py` walks the child documents too). Here the head goes through `run` and the rows being written
 * through `lines`; an edit after approval re-reads what is stored and calls {@link assertDimensionCells}.
 */
export async function assertDimensionCells(
  tx: DatabaseConnection,
  registry: DocumentRegistry,
  record: Readonly<Record<string, unknown>>,
  path: string,
  dimensions?: readonly DimensionInfo[],
): Promise<void> {
  const cells = DIMENSION_COLUMNS.filter((column) => text(record[column]));
  if (!cells.length) return;
  const active = dimensions ?? activeOf(await readDimensions(tx));
  for (const column of cells) {
    const dimension = active.find((entry) => entry.fieldname === column);
    const value = text(record[column]) as string;
    const catalog = dimension ? registry.get(dimension.documentType) : undefined;
    if (
      dimension &&
      catalog &&
      !(await recordExists(tx, catalog.collection, value))
    )
      throw new AccountingError(
        'ACCOUNTING_DIMENSION_VALUE_UNKNOWN',
        `${value} is not a record of ${dimension.label}.`,
        `${path}${column}`,
        { dimension: dimension.label, value },
      );
  }
}

export function createDimensionSaveCheck(
  deps: DimensionRulesDeps,
): DocumentSaveCheck {
  return {
    run: async ({ tx, type, record }) => {
      if (!DIMENSION_COLUMNS.every((column) => column in type.fields)) return;
      await assertDimensionCells(tx, deps.registry, record, '');
    },
    // The rows being written: each table that carries the six cells (the lines of both invoices, the deductions and advance taxes
    // of a payment entry, the lines of a journal entry).
    lines: async ({ tx, type, lines }) => {
      const carriers = type.lines.filter((line) =>
        DIMENSION_COLUMNS.every((column) => column in line.fields),
      );
      if (!carriers.length) return;
      const dimensions = activeOf(await readDimensions(tx));
      for (const line of carriers)
        for (const [index, row] of (lines[line.key] ?? []).entries())
          await assertDimensionCells(
            tx,
            deps.registry,
            row,
            `lines.${line.key}.${index}.`,
            dimensions,
          );
    },
  };
}
