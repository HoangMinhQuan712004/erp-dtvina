import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentCaller } from '../documents/service.js';
import type { DocumentRuleContext, DocumentRules } from '../documents/rules.js';
import { readNode, treeSql } from '../documents/tree.js';
import { PARENT_ONLY_ACCOUNT_TYPES, reportTypeOf } from './constants.js';
import { assertCurrency } from './fx.js';
import { AccountingError } from './errors.js';
import { assertFiscalYearDates, assertNoOverlap } from './fiscal-year.js';
import type { LedgerProbe } from './ledger.js';
import {
  accountNumbered,
  companyFieldsNaming,
  dateText,
  flag,
  readAccount,
  readCompanyRow,
  text,
} from './records.js';
import {
  accountingFramework,
  basisAllowed,
  isStatementBasis,
} from './framework.js';

/**
 * The rules of the three accounting catalogs, ported from ERPNext's own doctype classes. Each comment names the ERPNext file
 * and lines it follows (docs/design/accounting-fields/khai-bao.md lists the same rules per doctype). The framework's tree
 * rules (a parent that exists and is a group, no loop, a group with children stays a group, no delete with children) are
 * `server/documents/tree.ts`; what is here is what ERPNext's `validate` adds on top.
 *
 * Whatever depends on the ledger asks the {@link LedgerProbe}, which answers "no entries" until step B4 builds the ledger
 * (`ledger.ts`, TODO(B4)); the tests turn those branches on with a probe of their own.
 */

export interface AccountingRuleDeps {
  readonly ledger: () => LedgerProbe;
  /**
   * Whether the user holds the role the company names for frozen entries (`role_allowed_for_frozen_entries`), as the
   * permission page reads roles (people, units, heads); read outside any transaction.
   */
  readonly mayFreeze: (userId: string) => Promise<boolean>;
}

/** What `prepare` reads before the transaction: whether the caller may change an account's frozen flag. */
interface AccountPrepared {
  readonly mayFreeze: boolean;
}

const sameText = (a: unknown, b: unknown): boolean =>
  (text(a) ?? '') === (text(b) ?? '');

/** The text of a value written by the client, trimmed; blank is null (`cstr(...).strip()`, account.py 589 and chart importer 169). */
function cleaned(values: Record<string, unknown>, name: string): void {
  if (!(name in values)) return;
  const value = values[name];
  values[name] = typeof value === 'string' ? value.trim() || null : value;
}

// ---------------------------------------------------------------------------------------------------------------- accounts

/** account.py 130 to 142: some types belong to a group only, so a child may not carry its parent's. */
function assertParentChildType(
  accountType: string | null | undefined,
  parentType: string | null | undefined,
): void {
  if (
    accountType &&
    PARENT_ONLY_ACCOUNT_TYPES.includes(accountType) &&
    parentType === accountType
  )
    throw new AccountingError(
      'ACCOUNTING_ACCOUNT_TYPE_PARENT_ONLY',
      'Only a parent account can have this account type.',
      'accountType',
    );
}

/** account.py 401 to 415: the number is unique. */
async function assertNumberFree(
  tx: DatabaseConnection,
  accountNumber: string | null,
  exceptId?: string,
): Promise<void> {
  if (!accountNumber) return;
  const used = await accountNumbered(tx, accountNumber, exceptId);
  if (used)
    throw new AccountingError(
      'ACCOUNTING_ACCOUNT_NUMBER_TAKEN',
      `Account number ${accountNumber} is already used by ${used.name}.`,
      'accountNumber',
      { usedBy: used.name },
    );
}

/**
 * account.py 386 to 399: a blank currency takes the company's; another must be a currency of the catalog that is switched on
 * (`Link` to Currency, `enabled`). B17 takes the single-currency stop away: an account may be in a foreign currency.
 */
async function accountCurrency(
  tx: DatabaseConnection,
  value: unknown,
): Promise<string> {
  const company = text((await readCompanyRow(tx)).defaultCurrency) ?? 'VND';
  const given = text(value);
  if (given && given !== company) {
    const currency = await assertCurrency(tx, given, 'accountCurrency');
    if (!currency.active)
      throw new AccountingError(
        'ACCOUNTING_FX_CURRENCY_DISABLED',
        `The currency ${given} is switched off.`,
        'accountCurrency',
        { currency: given },
      );
    return given;
  }
  return company;
}

/** account.py 334 to 354: an account that is a company default cannot be disabled or made a group. */
async function assertNotDefault(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const fields = await companyFieldsNaming(tx, id);
  if (fields.length)
    throw new AccountingError(
      'ACCOUNTING_ACCOUNT_IS_DEFAULT',
      `The account is already set as ${fields[0]} of the company.`,
      undefined,
      { fields },
    );
}

/** account.py 264 to 271: the root has no parent and cannot be edited. */
function assertNotRoot(row: { parentAccount: string | null }): void {
  if (!row.parentAccount)
    throw new AccountingError(
      'ACCOUNTING_ACCOUNT_ROOT_NOT_EDITABLE',
      'A root account cannot be edited.',
    );
}

export function accountRules(deps: AccountingRuleDeps): DocumentRules {
  return {
    // account.py 101 to 105 (`is_allowed_to_set_frozen_value`): the role the company names holds the right to freeze.
    prepare: async (caller: DocumentCaller): Promise<AccountPrepared> => ({
      mayFreeze: await deps.mayFreeze(caller.userId),
    }),

    beforeCreate: async ({ tx }: DocumentRuleContext, values) => {
      cleaned(values, 'accountNumber');
      const parentId = text(values.parentAccount);
      // An account with no parent is a root (the chart loader makes them too, and a person may): account.py 235 to 240
      // `validate_root_details` wants a group, `validate_mandatory` (507) wants its root type and report type, and
      // `set_root_and_report_type` (169 to 200) gives the report type its root type's when only that was typed.
      if (!parentId) {
        if (!values.isGroup)
          throw new AccountingError(
            'ACCOUNTING_ACCOUNT_ROOT_MUST_BE_GROUP',
            'The root account must be a group.',
            'isGroup',
          );
        const rootType = text(values.rootType);
        if (!rootType)
          throw new AccountingError(
            'ACCOUNTING_ACCOUNT_ROOT_TYPE_REQUIRED',
            'Root Type is mandatory.',
            'rootType',
          );
        values.rootType = rootType;
        values.reportType = text(values.reportType) ?? reportTypeOf(rootType);
        await assertNumberFree(tx, text(values.accountNumber));
        values.accountCurrency = await accountCurrency(
          tx,
          values.accountCurrency,
        );
        return;
      }
      const parent = (await readAccount(tx, parentId))!;
      assertParentChildType(text(values.accountType), parent.accountType);
      await assertNumberFree(tx, text(values.accountNumber));
      // account.py 169 to 200: root and report type come from the parent, whatever was sent.
      values.rootType = parent.rootType;
      values.reportType = parent.reportType ?? reportTypeOf(parent.rootType!);
      values.accountCurrency = await accountCurrency(
        tx,
        values.accountCurrency,
      );
    },

    beforeUpdate: async (
      { tx, type, prepared }: DocumentRuleContext,
      { id, values },
    ) => {
      const row = (await readAccount(tx, id))!;
      assertNotRoot(row);
      cleaned(values, 'accountNumber');
      const parentId =
        'parentAccount' in values
          ? text(values.parentAccount)
          : row.parentAccount;
      if (!parentId)
        throw new AccountingError(
          'ACCOUNTING_ACCOUNT_PARENT_REQUIRED',
          'Choose the parent account.',
          'parentAccount',
        );
      const parent = (await readAccount(tx, parentId))!;
      const accountType =
        'accountType' in values ? text(values.accountType) : row.accountType;
      assertParentChildType(accountType, parent.accountType);
      if ('accountNumber' in values)
        await assertNumberFree(tx, text(values.accountNumber), id);

      const ledger = deps.ledger();
      // account.py 320 to 332: group and ledger, in this order.
      if ('isGroup' in values && Boolean(values.isGroup) !== row.isGroup) {
        if (await ledger.accountHasEntries(tx, id))
          throw new AccountingError(
            'ACCOUNTING_ACCOUNT_HAS_ENTRIES',
            'An account with entries cannot change between group and ledger.',
            'isGroup',
          );
        if (values.isGroup) {
          if (accountType)
            throw new AccountingError(
              'ACCOUNTING_ACCOUNT_TYPE_BLOCKS_GROUP',
              'An account with an account type cannot be made a group.',
              'isGroup',
            );
          await assertNotDefault(tx, id);
        }
      }

      // account.py 169 to 214: root and report type follow the parent; the report type of an account whose branch has
      // entries cannot change.
      const rootType = parent.rootType;
      const reportType = parent.reportType ?? reportTypeOf(rootType!);
      if (reportType !== row.reportType) {
        const sql = await treeSql(tx, type);
        const node = (await readNode(sql, id))!;
        if (
          await ledger.subtreeHasEntries(tx, { lft: node.lft, rgt: node.rgt })
        )
          throw new AccountingError(
            'ACCOUNTING_ACCOUNT_REPORT_TYPE_LOCKED',
            'The report type cannot change: the account or an account below it has entries.',
            'parentAccount',
          );
      }
      values.rootType = rootType;
      values.reportType = reportType;

      // account.py 356 to 365: only the role the company names changes the frozen flag.
      if (
        'freezeAccount' in values &&
        (text(values.freezeAccount) ?? 'no') !== (row.freezeAccount ?? 'no') &&
        !(prepared as AccountPrepared | undefined)?.mayFreeze
      )
        throw new AccountingError(
          'ACCOUNTING_ACCOUNT_FREEZE_NOT_ALLOWED',
          'You are not allowed to freeze or unfreeze accounts.',
          'freezeAccount',
        );

      // account.py 367 to 384: the balance must be on the side the account says it is.
      const balanceMustBe =
        'balanceMustBe' in values
          ? text(values.balanceMustBe)
          : row.balanceMustBe;
      if (balanceMustBe) {
        const balance = await ledger.balanceOf(tx, id);
        if (
          (balance > 0 && balanceMustBe === 'credit') ||
          (balance < 0 && balanceMustBe === 'debit')
        )
          throw new AccountingError(
            'ACCOUNTING_ACCOUNT_BALANCE_MUST_BE',
            'The balance is already on the other side.',
            'balanceMustBe',
          );
      }

      // account.py 386 to 399: a blank currency is the company's; with entries it cannot change.
      if ('accountCurrency' in values || !row.accountCurrency) {
        const currency = await accountCurrency(
          tx,
          'accountCurrency' in values
            ? values.accountCurrency
            : row.accountCurrency,
        );
        if (
          row.accountCurrency &&
          currency !== row.accountCurrency &&
          (await ledger.accountHasEntries(tx, id))
        )
          throw new AccountingError(
            'ACCOUNTING_ACCOUNT_CURRENCY_LOCKED',
            'The currency cannot change after entries are made.',
            'accountCurrency',
          );
        values.accountCurrency = currency;
      }
    },

    // account.py 183 to 194: a group's root and report type reach every account below it.
    afterUpdate: async (
      { tx, type }: DocumentRuleContext,
      { id, before, values },
    ) => {
      const group =
        'isGroup' in values ? Boolean(values.isGroup) : flag(before.isGroup);
      if (!group) return;
      const changed: Record<string, unknown> = {};
      if (!sameText(before.rootType, values.rootType))
        changed.root_type = values.rootType;
      if (!sameText(before.reportType, values.reportType))
        changed.report_type = values.reportType;
      if (!Object.keys(changed).length) return;
      const sql = await treeSql(tx, type);
      const node = (await readNode(sql, id))!;
      await sql
        .knex(sql.table)
        .where('lft', '>', node.lft)
        .where('rgt', '<', node.rgt)
        .update(changed);
    },

    // account.py 514 to 522 (`on_trash`): an account with entries stays; ERPNext's link check also keeps a company default.
    beforeRemove: async ({ tx }: DocumentRuleContext, { id }) => {
      if (await deps.ledger().accountHasEntries(tx, id))
        throw new AccountingError(
          'ACCOUNTING_ACCOUNT_HAS_ENTRIES',
          'An account with entries cannot be deleted.',
        );
      await assertNotDefault(tx, id);
    },

    // account.py 312 to 318: disabling an account that is a company default is refused; the root cannot be edited at all.
    beforeActive: async ({ tx }: DocumentRuleContext, { id, active }) => {
      const row = (await readAccount(tx, id))!;
      assertNotRoot(row);
      if (!active) await assertNotDefault(tx, id);
    },
  };
}

// -------------------------------------------------------------------------------------------------------------- cost centres

/** The root cost centre of the company: the one with no parent. */
async function costCenterRow(tx: DatabaseConnection, id: string) {
  return tx.query
    .selectFrom('costCenters')
    .select(['id', 'name', 'parentCostCenter', 'isGroup', 'costCenterNumber'])
    .where('id', '=', id)
    .executeTakeFirst<{
      id: string;
      name: string;
      parentCostCenter: string | null;
      isGroup: unknown;
      costCenterNumber: string | null;
    }>();
}

export function costCenterRules(deps: AccountingRuleDeps): DocumentRules {
  return {
    beforeCreate: async (_context: DocumentRuleContext, values) => {
      cleaned(values, 'costCenterNumber');
      // cost_center.py 57 to 61: only the root, made with the company, has no parent.
      if (!text(values.parentCostCenter))
        throw new AccountingError(
          'ACCOUNTING_COST_CENTER_PARENT_REQUIRED',
          'Choose the parent cost centre.',
          'parentCostCenter',
        );
    },

    beforeUpdate: async ({ tx }: DocumentRuleContext, { id, values }) => {
      const row = (await costCenterRow(tx, id))!;
      cleaned(values, 'costCenterNumber');
      const root = !text(row.parentCostCenter);
      // cost_center.py 57 to 61.
      if (root && text(values.parentCostCenter))
        throw new AccountingError(
          'ACCOUNTING_COST_CENTER_ROOT_HAS_PARENT',
          'The root cannot have a parent cost centre.',
          'parentCostCenter',
        );
      if (
        !root &&
        'parentCostCenter' in values &&
        !text(values.parentCostCenter)
      )
        throw new AccountingError(
          'ACCOUNTING_COST_CENTER_PARENT_REQUIRED',
          'Choose the parent cost centre.',
          'parentCostCenter',
        );
      if (root && 'name' in values) {
        const company = text((await readCompanyRow(tx)).companyName);
        if (values.name !== company)
          throw new AccountingError(
            'ACCOUNTING_COST_CENTER_PARENT_REQUIRED',
            'The root cost centre carries the company name.',
            'name',
          );
      }
      // khai-bao.md, Cost Center: the number is read-only once saved (cost_center.json `read_only_depends_on`).
      if (
        'costCenterNumber' in values &&
        !sameText(values.costCenterNumber, row.costCenterNumber)
      )
        throw new AccountingError(
          'ACCOUNTING_COST_CENTER_NUMBER_LOCKED',
          'The cost centre number cannot be changed.',
          'costCenterNumber',
        );
      // cost_center.py 89 to 123: a group becomes a leaf only without entries (children are the tree's rule); a leaf becomes
      // a group only without a cost centre allocation (stage 2, TODO: `Cost Center Allocation` has no table yet) and entries.
      if ('isGroup' in values && Boolean(values.isGroup) !== flag(row.isGroup))
        if (await deps.ledger().costCenterHasEntries(tx, id))
          throw new AccountingError(
            'ACCOUNTING_COST_CENTER_HAS_ENTRIES',
            'A cost centre with entries cannot change between group and ledger.',
            'isGroup',
          );
    },

    beforeRemove: async ({ tx }: DocumentRuleContext, { id }) => {
      if (await deps.ledger().costCenterHasEntries(tx, id))
        throw new AccountingError(
          'ACCOUNTING_COST_CENTER_HAS_ENTRIES',
          'A cost centre with entries cannot be deleted.',
        );
      const company = await readCompanyRow(tx);
      for (const field of ['costCenter', 'roundOffCostCenter'])
        if (company[field] === id)
          throw new AccountingError(
            'ACCOUNTING_COST_CENTER_IS_DEFAULT',
            `The cost centre is already set as ${field} of the company.`,
            undefined,
            { field },
          );
    },
  };
}

// -------------------------------------------------------------------------------------------------------------- fiscal years

const SET_ONCE = ['yearStartDate', 'yearEndDate', 'isShortYear'] as const;

/** `fiscal_year.json`: `name` is the year and is unique (autoname `field:year`). */
async function assertYearNameFree(
  tx: DatabaseConnection,
  name: string,
  exceptId?: string,
): Promise<void> {
  let query = tx.query
    .selectFrom('fiscalYears')
    .select(['id'])
    .where('name', '=', name);
  if (exceptId) query = query.where('id', '!=', exceptId);
  if (await query.executeTakeFirst())
    throw new AccountingError(
      'ACCOUNTING_FISCAL_YEAR_NAME_TAKEN',
      `The fiscal year ${name} already exists.`,
      'name',
    );
}

/**
 * `statementBasis` must be one the company's regime has a set for: `micro` is Circular 133 only (TT133 Điều 71 khoản 3), so a
 * Circular 99 company cannot pick it (docs/design/accounting-fields/bctc-bo-sung.md 1).
 */
async function assertStatementBasis(
  tx: Parameters<typeof readCompanyRow>[0],
  basis: unknown,
): Promise<void> {
  if (basis === undefined || basis === null) return;
  if (
    !isStatementBasis(basis) ||
    !basisAllowed(
      accountingFramework(text((await readCompanyRow(tx)).chartOfAccounts)),
      basis,
    )
  )
    throw new AccountingError(
      'ACCOUNTING_FISCAL_YEAR_BASIS',
      "This statement basis does not exist for the company's accounting regime.",
      'statementBasis',
    );
}

export function fiscalYearRules(): DocumentRules {
  return {
    beforeCreate: async ({ tx }: DocumentRuleContext, values) => {
      // `auto_created` is read-only and hidden: only the schedule sets it (fiscal_year.json).
      values.autoCreated = false;
      await assertStatementBasis(tx, values.statementBasis);
      await assertYearNameFree(tx, String(values.name));
      assertFiscalYearDates({
        start: String(values.yearStartDate),
        end: String(values.yearEndDate),
        short: values.isShortYear === true,
      });
      await assertNoOverlap(tx, {
        start: String(values.yearStartDate),
        end: String(values.yearEndDate),
      });
    },

    beforeUpdate: async (
      { tx }: DocumentRuleContext,
      { id, before, values },
    ) => {
      // fiscal_year.json: the dates and the short-year flag are `set_only_once`; `auto_created` is not for a person.
      for (const name of SET_ONCE) {
        if (!(name in values)) continue;
        const was =
          name === 'isShortYear' ? flag(before[name]) : dateText(before[name]);
        const now =
          name === 'isShortYear' ? values[name] === true : values[name];
        if (was !== now)
          throw new AccountingError(
            'ACCOUNTING_FISCAL_YEAR_LOCKED',
            `${name} is set once and cannot be changed.`,
            name,
          );
      }
      if (
        'autoCreated' in values &&
        values.autoCreated !== flag(before.autoCreated)
      )
        throw new AccountingError(
          'ACCOUNTING_FISCAL_YEAR_LOCKED',
          'autoCreated is set by the schedule only.',
          'autoCreated',
        );
      if ('statementBasis' in values)
        await assertStatementBasis(tx, values.statementBasis);
      if ('name' in values)
        await assertYearNameFree(tx, String(values.name), id);
      // `validate` runs on every save (fiscal_year.py 33 to 35); with the dates fixed it can only find what a hand-made row
      // had already, so the checks run on the stored dates.
      const record = before;
      const start = dateText(record.yearStartDate);
      const end = dateText(record.yearEndDate);
      if (start && end) {
        assertFiscalYearDates({ start, end, short: flag(record.isShortYear) });
        await assertNoOverlap(tx, { start, end, exceptId: id });
      }
    },
  };
}
