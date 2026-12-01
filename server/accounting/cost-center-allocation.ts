import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentRuleContext, DocumentRules } from '../documents/rules.js';
import {
  ALLOCATION_COLLECTION,
  ALLOCATION_LINES,
  ALLOCATION_LINES_COLLECTION,
} from './dimension-types.js';
import { AccountingError } from './errors.js';
import { GL_TABLE } from './ledger-sql.js';
import { precisionOf, roundWith } from './posting-math.js';
import {
  NO_GUARDS,
  type GuardContext,
  type LedgerLine,
  type PostingGuards,
} from './posting-types.js';
import { dateText, flag, text } from './records.js';

/**
 * The cost centre allocation (docs/design/accounting-fields/gd2-so-ky-chieu.md 3; ERPNext `cost_center_allocation.py` and
 * `general_ledger.py:distribute_gl_based_on_cost_center_allocation`).
 *
 * - {@link checkAllocation} is `validate` of the document: run when it is saved and again when it is approved, because another
 *   allocation may have been approved in between.
 * - {@link createAllocationGuards} fills step 5a of the posting path: a ledger line on a main cost centre is split between the
 *   centres of the allocation in force on the posting date (the approved one with the latest `valid_from` not after it).
 */

type Row = Record<string, unknown>;

export interface AllocationInput {
  readonly id?: string | undefined;
  readonly mainCostCenter: string | null;
  readonly validFrom: string | null;
  readonly lines: readonly { costCenter: string | null; percentage: number }[];
}

export interface AllocationWarning {
  readonly reason: 'FUTURE_ALLOCATION';
  readonly message: string;
  readonly metadata: Readonly<Record<string, unknown>>;
}

const percentOf = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Reads the stored lines of an allocation. */
export async function readAllocationLines(
  connection: DatabaseConnection,
  id: string,
): Promise<AllocationInput['lines']> {
  const rows = await connection.query
    .selectFrom(ALLOCATION_LINES_COLLECTION)
    .select(['costCenter', 'percentage'])
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  return rows.map((row) => ({
    costCenter: text(row.costCenter),
    percentage: percentOf(row.percentage),
  }));
}

/**
 * `validate` of `CostCenterAllocation` (cost_center_allocation.py):
 * the percentages are each above 0 and the sum is 100 (to 9 decimals, as the column holds); the main centre is not one of the
 * lines; neither the main nor a line is a group or disabled; no other approved allocation has the same main centre and the same
 * `valid_from`; the main centre is not a line of another approved allocation and no line is the main centre of another one.
 * Returns the warnings (the ledger already holds an entry on the main centre on or after `valid_from`: that entry is not split).
 */
export async function checkAllocation(
  connection: DatabaseConnection,
  input: AllocationInput,
): Promise<AllocationWarning[]> {
  const main = input.mainCostCenter;
  const lines = input.lines;
  lines.forEach((line, index) => {
    if (!(line.percentage > 0))
      throw new AccountingError(
        'ACCOUNTING_CCA_PERCENTAGE',
        `Row ${index + 1}: the percentage must be greater than 0.`,
        `${ALLOCATION_LINES}.${index}.percentage`,
        { percentage: line.percentage },
      );
  });
  // Scaled to integers so 33.333333333 + 33.333333333 + 33.333333334 is exactly 100.
  const scaled = lines.reduce(
    (sum, line) => sum + Math.round(line.percentage * 1e9),
    0,
  );
  if (lines.length && scaled !== 100 * 1e9)
    throw new AccountingError(
      'ACCOUNTING_CCA_PERCENTAGE_TOTAL',
      'Total percentage allocation should be equal to 100.',
      ALLOCATION_LINES,
      { total: scaled / 1e9 },
    );
  if (!main) return [];
  if (input.validFrom)
    await checkAfterLastEntry(connection, main, input.validFrom);
  if (lines.some((line) => line.costCenter === main))
    throw new AccountingError(
      'ACCOUNTING_CCA_MAIN_IN_CHILDREN',
      'The main cost centre cannot be one of the cost centres it is split into.',
      ALLOCATION_LINES,
    );
  const ids = [main, ...lines.map((line) => line.costCenter)].filter(
    (value): value is string => Boolean(value),
  );
  const centres = await connection.query
    .selectFrom('costCenters')
    .select(['id', 'name', 'isGroup', 'active'])
    .where('id', 'in', [...new Set(ids)])
    .execute<Row>();
  const byId = new Map(centres.map((row) => [String(row.id), row]));
  const check = (id: string | null, field: string): void => {
    const row = id ? byId.get(id) : undefined;
    if (!row) return;
    if (flag(row.isGroup))
      throw new AccountingError(
        'ACCOUNTING_CCA_COST_CENTER_GROUP',
        `${String(row.name)} is a group: choose a cost centre that posts.`,
        field,
        { costCenter: String(row.name) },
      );
    if (!flag(row.active))
      throw new AccountingError(
        'ACCOUNTING_CCA_COST_CENTER_DISABLED',
        `${String(row.name)} is disabled.`,
        field,
        { costCenter: String(row.name) },
      );
  };
  check(main, 'mainCostCenter');
  lines.forEach((line, index) =>
    check(line.costCenter, `${ALLOCATION_LINES}.${index}.costCenter`),
  );
  if (input.validFrom) {
    // Another approved allocation of the same main centre on the same day.
    const clash = (
      await connection.query
        .selectFrom(ALLOCATION_COLLECTION)
        .select(['id', 'number'])
        .where('status', '=', 'approved')
        .where('mainCostCenter', '=', main)
        .where('validFrom', '=', input.validFrom)
        .execute<Row>()
    ).find((row) => String(row.id) !== input.id);
    if (clash)
      throw new AccountingError(
        'ACCOUNTING_CCA_DUPLICATE',
        `Allocation ${String(clash.number)} already has the cost centre ${main} valid from ${input.validFrom}.`,
        'validFrom',
        { allocation: String(clash.number) },
      );
  }
  // The main centre of this allocation is a line of another one, or a line of this one is the main centre of another one.
  const others = (
    await connection.query
      .selectFrom(ALLOCATION_COLLECTION)
      .select(['id', 'number', 'mainCostCenter'])
      .where('status', '=', 'approved')
      .execute<Row>()
  ).filter((row) => String(row.id) !== input.id);
  if (others.length) {
    const childRows = await connection.query
      .selectFrom(ALLOCATION_LINES_COLLECTION)
      .select(['documentId', 'costCenter'])
      .where(
        'documentId',
        'in',
        others.map((row) => String(row.id)),
      )
      .execute<Row>();
    const nameOf = new Map(others.map((row) => [String(row.id), row]));
    const asChild = childRows.find((row) => text(row.costCenter) === main);
    if (asChild)
      throw new AccountingError(
        'ACCOUNTING_CCA_MAIN_IS_CHILD',
        `Cost centre ${main} is already allocated in ${String(nameOf.get(String(asChild.documentId))?.number)}.`,
        'mainCostCenter',
        { allocation: String(nameOf.get(String(asChild.documentId))?.number) },
      );
    const wanted = new Set(
      lines.map((line) => line.costCenter).filter(Boolean) as string[],
    );
    const asMain = others.find((row) => wanted.has(String(row.mainCostCenter)));
    if (asMain)
      throw new AccountingError(
        'ACCOUNTING_CCA_CHILD_IS_MAIN',
        `Cost centre ${String(asMain.mainCostCenter)} is the main cost centre of ${String(asMain.number)}.`,
        ALLOCATION_LINES,
        { allocation: String(asMain.number) },
      );
  }
  return input.validFrom ? warningsOf(connection, input) : [];
}

/**
 * `validate_from_date_based_on_existing_gle`: `valid_from` must be after the posting date of the last entry of the main cost centre,
 * which was posted whole and is not split afterwards.
 */
async function checkAfterLastEntry(
  connection: DatabaseConnection,
  main: string,
  validFrom: string,
): Promise<void> {
  const knex = await connection.client<Knex>();
  const row = await knex(GL_TABLE)
    .max({ last: 'posting_date' })
    .where('cost_center', main)
    .where('is_cancelled', false)
    .first<{ last?: unknown } | undefined>();
  const last = dateText(row?.last);
  if (last && validFrom <= last)
    throw new AccountingError(
      'ACCOUNTING_CCA_VALID_FROM',
      `Valid From must be after ${last} as last GL Entry against the cost center ${main} posted on this date.`,
      'validFrom',
      { lastEntry: last },
    );
}

/**
 * `validate_backdated_allocation`: a later approved allocation of the same centre ends this one the day before it starts. Read for
 * the page (`GET /accounting/costCenterAllocations/warnings`), which says it beside the save as ERPNext does with `msgprint`.
 */
export async function warningsOf(
  connection: DatabaseConnection,
  input: AllocationInput,
): Promise<AllocationWarning[]> {
  if (!input.mainCostCenter || !input.validFrom) return [];
  const later = (
    await connection.query
      .selectFrom(ALLOCATION_COLLECTION)
      .select(['id', 'number', 'validFrom'])
      .where('status', '=', 'approved')
      .where('mainCostCenter', '=', input.mainCostCenter)
      .where('validFrom', '>=', input.validFrom)
      .orderBy('validFrom')
      .execute<Row>()
  ).find((row) => String(row.id) !== input.id);
  if (!later) return [];
  return [
    {
      reason: 'FUTURE_ALLOCATION',
      message: `Another allocation ${String(later.number)} applies from ${dateText(later.validFrom)}, so this one applies up to the day before.`,
      metadata: {
        allocation: String(later.number),
        validFrom: dateText(later.validFrom),
      },
    },
  ];
}

/** The rules of the document: what is checked when it is saved, from the header and the lines being written. */
export function costCenterAllocationRules(): DocumentRules {
  return {
    lines: async (context: DocumentRuleContext, change) => {
      const rows =
        change.lines?.[ALLOCATION_LINES] ??
        (change.id
          ? ((await readAllocationLines(
              context.tx,
              change.id,
            )) as unknown as Row[])
          : []);
      const merged = { ...(change.before ?? {}), ...change.values };
      await checkAllocation(context.tx, {
        id: change.id,
        mainCostCenter: text(merged.mainCostCenter),
        validFrom: dateText(merged.validFrom),
        lines: rows.map((row) => ({
          costCenter: text(row.costCenter),
          percentage: percentOf(row.percentage),
        })),
      });
    },
  };
}

/** The same check when the allocation is approved: the stored record, with the others as they are now. */
export async function checkStoredAllocation(
  connection: DatabaseConnection,
  id: string,
): Promise<AllocationWarning[]> {
  const row = await connection.query
    .selectFrom(ALLOCATION_COLLECTION)
    .select(['id', 'mainCostCenter', 'validFrom'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row) return [];
  return checkAllocation(connection, {
    id,
    mainCostCenter: text(row.mainCostCenter),
    validFrom: dateText(row.validFrom),
    lines: await readAllocationLines(connection, id),
  });
}

/** The warnings of an allocation as it stands (a draft too), for the page to show next to its save. */
export const allocationWarnings = checkStoredAllocation;

interface Split {
  readonly costCenter: string;
  readonly percentage: number;
}

/**
 * `get_cost_center_allocation_data`: for each main centre of the voucher, the lines of the approved allocation with the latest
 * `valid_from` not after the posting date. Two statements however many lines the voucher has.
 */
export async function allocationsFor(
  connection: DatabaseConnection,
  postingDate: string,
  centres: readonly string[],
): Promise<Map<string, Split[]>> {
  const result = new Map<string, Split[]>();
  if (!centres.length) return result;
  const heads = await connection.query
    .selectFrom(ALLOCATION_COLLECTION)
    .select(['id', 'mainCostCenter', 'validFrom'])
    .where('status', '=', 'approved')
    .where('validFrom', '<=', postingDate)
    .where('mainCostCenter', 'in', [...centres])
    .execute<Row>();
  const latest = new Map<string, Row>();
  for (const head of heads) {
    const main = String(head.mainCostCenter);
    const kept = latest.get(main);
    if (
      !kept ||
      String(dateText(head.validFrom)) > String(dateText(kept.validFrom))
    )
      latest.set(main, head);
  }
  if (!latest.size) return result;
  const rows = await connection.query
    .selectFrom(ALLOCATION_LINES_COLLECTION)
    .select(['documentId', 'costCenter', 'percentage'])
    .where(
      'documentId',
      'in',
      [...latest.values()].map((head) => String(head.id)),
    )
    .orderBy('sort')
    .execute<Row>();
  for (const [main, head] of latest) {
    const splits = rows
      .filter((row) => String(row.documentId) === String(head.id))
      .map((row) => ({
        costCenter: String(row.costCenter),
        percentage: percentOf(row.percentage),
      }));
    if (splits.length) result.set(main, splits);
  }
  return result;
}

/**
 * Step 5a (`general_ledger.py:distribute_gl_based_on_cost_center_allocation`): each line on a main centre is copied once per centre
 * of its allocation with the four amounts times the percentage, rounded to the currency's precision. The period closing voucher
 * is not split.
 */
export function createAllocationGuards(
  base: PostingGuards = NO_GUARDS,
): PostingGuards {
  return {
    ...base,
    distributeByCostCenterAllocation: async (
      context: GuardContext,
      incoming: LedgerLine[],
    ): Promise<LedgerLine[]> => {
      const lines = await base.distributeByCostCenterAllocation(
        context,
        incoming,
      );
      if (context.type === 'periodClosingVoucher' || !context.postingDate)
        return lines;
      const centres = [
        ...new Set(
          lines
            .map((line) => line.costCenter)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      const allocations = await allocationsFor(
        context.connection,
        context.postingDate,
        centres,
      );
      if (!allocations.size) return lines;
      const precision = precisionOf(context.company.defaultCurrency);
      const round = roundWith(context.settings.roundingMethod);
      const roundOffAccount = context.company.roundOffAccount;
      const out: LedgerLine[] = [];
      for (const line of lines) {
        const splits = line.costCenter
          ? allocations.get(line.costCenter)
          : undefined;
        if (!splits) {
          out.push(line);
          continue;
        }
        // The round-off line is not split: it goes whole to the first cost centre of the allocation.
        if (roundOffAccount && line.account === roundOffAccount) {
          out.push({ ...line, costCenter: splits[0].costCenter });
          continue;
        }
        // Each share is the amount times the running percentage, less what the shares before it took, so the shares add up to
        // the line exactly (`split_gl_entry_by_cost_center_allocation`).
        const transactionPrecision = precisionOf(line.transactionCurrency);
        const fields = [
          ['debit', precision],
          ['credit', precision],
          ['debitInAccountCurrency', precision],
          ['creditInAccountCurrency', precision],
          ['debitInTransactionCurrency', transactionPrecision],
          ['creditInTransactionCurrency', transactionPrecision],
        ] as const;
        const taken: Record<string, number> = {};
        let cumulative = 0;
        for (const split of splits) {
          cumulative += split.percentage;
          const share: LedgerLine = {
            ...line,
            costCenter: split.costCenter,
            dimensions: { ...line.dimensions },
          };
          for (const [field, digits] of fields) {
            const until = round((line[field] * cumulative) / 100, digits);
            share[field] = round(until - (taken[field] ?? 0), digits);
            taken[field] = until;
          }
          out.push(share);
        }
      }
      return out;
    },
  };
}
