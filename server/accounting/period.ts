import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRegistry } from '../documents/registry.js';
import type { DocumentRules, DocumentRuleContext } from '../documents/rules.js';
import type { DocumentSaveCheck } from '../documents/service.js';
import { companyToday } from './company-today.js';
import { AccountingError } from './errors.js';
import type { GuardContext, PostingGuards } from './posting-types.js';
import { NO_GUARDS } from './posting-types.js';
import { dateText, text } from './records.js';

/**
 * The accounting period (accounts/doctype/accounting_period/accounting_period.py, docs/design/accounting-fields/
 * gd2-so-ky-chieu.md 1.1 and 1.2): a range of dates in which the books are closed to the document types listed in its
 * `closedDocuments` (`closed = 1`), except for the person who holds its `exemptedRole`. It is not submitted: saving it is what
 * opens or closes the books, so who may save it is the permission `doc.accountingPeriod` (decision 8 of the coordinator,
 * 2026-11-28: as ERPNext, the accounting users may create, change and delete a period).
 *
 * It stops in two places, both ported here:
 *
 * 1. the save of a document of a listed type, a draft included (`validate_accounting_period_on_doc_save`, hook `validate` of the
 *    eighteen types): {@link createPeriodSaveCheck}, a `DocumentService` save check;
 * 2. the posting path, at the posting date of the entries and also when a voucher is cancelled
 *    (`validate_accounting_period`, general_ledger.py:53 and :682): {@link createPeriodGuards}.
 *
 * Where erp2 differs: one company, so there is no `company` column and the name is the period name (ERPNext adds the company's
 * abbreviation); the list of types a period closes is the types that post to the ledger plus the period closing voucher, instead
 * of the hook `period_closing_doctypes`.
 */

export const PERIOD_TYPE = 'accountingPeriod';
export const PERIOD_TABLE = 'accountingPeriods';
export const PERIOD_CLOSED_TABLE = 'accountingPeriodClosedDocuments';
export const PERIOD_CLOSED_LINES = 'closedDocuments';
export const PCV_TYPE = 'periodClosingVoucher';

/**
 * The types a period can close (`period_closing_doctypes`, hooks.py:392-411): every type that posts to the ledger, and the
 * period closing voucher, which ERPNext lists although it posts by its own path. Bank Clearance is not listed (its save skips the
 * check), and the stock and asset types do not exist yet.
 */
export function closableTypes(registry: DocumentRegistry): string[] {
  const keys = registry
    .list()
    .filter((type) => type.accounting || type.key === PCV_TYPE)
    .map((type) => type.key);
  return [...new Set(keys)].sort();
}

/**
 * The date a document of this type is dated for the check: `posting_date`, or `period_end_date` for the period closing voucher.
 * Null when the type posts nothing and is not the voucher.
 */
export function dateFieldOf(
  registry: DocumentRegistry,
  typeKey: string,
): string | null {
  if (typeKey === PCV_TYPE) return 'periodEndDate';
  return registry.get(typeKey)?.accounting?.postingDate ?? null;
}

export interface ClosedPeriod {
  readonly id: string;
  readonly name: string;
  readonly exemptedRole: string | null;
}

/**
 * The first period that is not disabled, holds the date, and closes the type (`closed = 1`). `accounting_periods[0]` of ERPNext is
 * whichever row the database returns first; here the earliest start, so it is the same one each time.
 */
export async function findClosedPeriod(
  connection: DatabaseConnection,
  typeKey: string,
  date: string,
): Promise<ClosedPeriod | null> {
  const periods = await connection.query
    .selectFrom(PERIOD_TABLE)
    .select(['id', 'name', 'exemptedRole'])
    .where('active', '=', true)
    .where('startDate', '<=', date)
    .where('endDate', '>=', date)
    .orderBy('startDate')
    .orderBy('id')
    .execute<{ id: string; name: string; exemptedRole: string | null }>();
  if (!periods.length) return null;
  const closing = await connection.query
    .selectFrom(PERIOD_CLOSED_TABLE)
    .select(['documentId'])
    .where('documentType', '=', typeKey)
    .where('closed', '=', true)
    .where(
      'documentId',
      'in',
      periods.map((period) => period.id),
    )
    .execute<{ documentId: string }>();
  const ids = new Set(closing.map((row) => row.documentId));
  const found = periods.find((period) => ids.has(period.id));
  return found
    ? { id: found.id, name: found.name, exemptedRole: text(found.exemptedRole) }
    : null;
}

/** The posting path's guard: gl_validator.validate_accounting_period, at the voucher's type and the date of the entries. */
export function createPeriodGuards(
  base: PostingGuards = NO_GUARDS,
): PostingGuards {
  return {
    ...base,
    validateAccountingPeriod: async (
      context: GuardContext,
      postingDate: string,
    ) => {
      await base.validateAccountingPeriod(context, postingDate);
      const period = await findClosedPeriod(
        context.connection,
        context.type,
        postingDate,
      );
      if (!period) return;
      if (
        period.exemptedRole &&
        context.exemptedRoles?.includes(period.exemptedRole)
      )
        return;
      throw new AccountingError(
        'ACCOUNTING_PERIOD_CLOSED',
        `You cannot create or cancel any accounting entries within the closed Accounting Period ${period.name}.`,
        undefined,
        { period: period.name, postingDate },
      );
    },
  };
}

/**
 * `validate_accounting_period_on_doc_save` as a save check. `prepare` (root connection, before the transaction) finds which of the
 * exempted roles of all periods the person holds, because the organisation snapshot cannot be read inside a transaction.
 */
export function createPeriodSaveCheck(deps: {
  readonly registry: DocumentRegistry;
  readonly connection: () => DatabaseConnection;
  readonly holdsRole: (userId: string, role: string) => Promise<boolean>;
}): DocumentSaveCheck {
  return {
    prepare: async (type, caller) => {
      if (!dateFieldOf(deps.registry, type.key)) return [];
      return exemptedRolesHeld(deps.connection(), (role) =>
        deps.holdsRole(caller.userId, role),
      );
    },
    run: async ({ tx, type, record, prepared }) => {
      const field = dateFieldOf(deps.registry, type.key);
      if (!field) return;
      const date = dateText(record[field]);
      if (!date) return;
      const period = await findClosedPeriod(tx, type.key, date);
      if (!period) return;
      if (
        period.exemptedRole &&
        (prepared as readonly string[] | undefined)?.includes(
          period.exemptedRole,
        )
      )
        return;
      throw new AccountingError(
        'ACCOUNTING_PERIOD_CLOSED_DOCUMENT',
        `You cannot create a ${type.key} within the closed Accounting Period ${period.name}.`,
        field,
        { period: period.name, type: type.key, date },
      );
    },
  };
}

/** The exempted roles of the periods that the person holds (read through the root connection, before a transaction). */
export async function exemptedRolesHeld(
  connection: DatabaseConnection,
  holds: (role: string) => Promise<boolean>,
): Promise<string[]> {
  const rows = await connection.query
    .selectFrom(PERIOD_TABLE)
    .select(['exemptedRole'])
    .where('active', '=', true)
    .where('exemptedRole', 'is not', null)
    .execute<{ exemptedRole: string | null }>();
  const roles = [...new Set(rows.map((row) => text(row.exemptedRole)))].filter(
    (role): role is string => role !== null,
  );
  const held: string[] = [];
  for (const role of roles) if (await holds(role)) held.push(role);
  return held;
}

const todayText = (): string => companyToday();

/** The rules of the accounting period catalog: `validate_dates`, `validate_overlap`, `before_insert`. */
export function accountingPeriodRules(deps: {
  readonly registry: DocumentRegistry;
  readonly today?: () => string;
}): DocumentRules {
  const today = deps.today ?? todayText;
  const check = async (
    tx: DatabaseConnection,
    record: Readonly<Record<string, unknown>>,
    exceptId: string | null,
  ): Promise<void> => {
    const start = dateText(record.startDate);
    const end = dateText(record.endDate);
    if (!start || !end) return;
    if (start > end)
      throw new AccountingError(
        'ACCOUNTING_PERIOD_DATES',
        'Start Date cannot be after End Date.',
        'startDate',
      );
    if (end > today())
      throw new AccountingError(
        'ACCOUNTING_PERIOD_FUTURE',
        `Accounting Period cannot be created for a future date. End Date ${end} is after today.`,
        'endDate',
        { endDate: end },
      );
    // Every period counts, a disabled one too (`validate_overlap` does not filter `disabled`).
    const query = tx.query
      .selectFrom(PERIOD_TABLE)
      .select(['id', 'name'])
      .where('startDate', '<=', end)
      .where('endDate', '>=', start);
    const clashes = (
      await query.execute<{ id: string; name: string }>()
    ).filter((row) => row.id !== exceptId);
    if (clashes.length)
      throw new AccountingError(
        'ACCOUNTING_PERIOD_OVERLAP',
        `Accounting Period overlaps with ${clashes[0].name}.`,
        'startDate',
        { period: clashes[0].name },
      );
  };
  const known = () => new Set(closableTypes(deps.registry));
  const checkTypes = (rows: readonly Record<string, unknown>[] | undefined) => {
    const allowed = known();
    (rows ?? []).forEach((row, index) => {
      const type = text(row.documentType);
      if (!type || !allowed.has(type))
        throw new AccountingError(
          'ACCOUNTING_PERIOD_DOCUMENT_TYPE',
          `${type ?? ''} is not a document type a period can close.`,
          `closedDocuments.${index}.documentType`,
          { documentType: type },
        );
    });
  };
  return {
    beforeCreate: async ({ tx }: DocumentRuleContext, values) => {
      await check(tx, values, null);
    },
    beforeUpdate: async (
      { tx }: DocumentRuleContext,
      { id, before, values },
    ) => {
      await check(tx, { ...before, ...values }, id);
    },
    lines: async (_context, change) => {
      const rows = change.lines?.[PERIOD_CLOSED_LINES];
      checkTypes(rows);
      // `before_insert` fills the table when it is empty: every type, closed.
      if (!change.id && !rows?.length)
        change.replaceLines(
          PERIOD_CLOSED_LINES,
          closableTypes(deps.registry).map((documentType) => ({
            documentType,
            closed: true,
          })),
        );
    },
  };
}
