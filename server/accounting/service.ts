import type { AppAuthorization } from '@nocobase/app-plugin-authorization/server';
import type { Knex } from 'knex';
import type { DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { AuditService } from '../audit/service.js';
import type { DocumentRegistry, DocumentType } from '../documents/registry.js';
import {
  closeGap,
  lockTree,
  moveNode,
  readNode,
  treeSql,
} from '../documents/tree.js';
import { searchWords } from '../documents/search.js';
import type { NumberingService } from '../numbering/service.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';
import type { OrganizationService } from '../organization/service.js';
import { roleHolders } from '../approval/sources.js';
import {
  receiptCall,
  replayReceipt,
  transactionUnder,
  type OperationReceipt,
} from '../shared/operation-receipt.js';
import {
  chartFromRows,
  listChartKeys,
  listChartTemplates,
  parseCsv,
  rowsOfWorkbook,
  type ChartNode,
  flatten,
} from './chart.js';
import { loadChart, type ChartLoadResult } from './chart-load.js';
import {
  fileProblem,
  previewRows,
  previewTemplate,
  type ChartPreview,
} from './chart-preview.js';
import type { TaxSeed } from './taxes-setup.js';
import {
  readCompany,
  updateCompany,
  type CompanyInput,
  type CompanyView,
} from './company.js';
import { COMPANY_ACCOUNT_FIELDS } from './constants.js';
import {
  readInherited,
  type InheritedType,
  type InheritedValues,
} from './inherited.js';
import { readDimensions, type DimensionInfo } from './dimensions.js';
import { AccountingError } from './errors.js';
import { autoCreateFiscalYears, type AutoCreated } from './fiscal-year.js';
import type { AccountingLedger } from './ledger.js';
import { asString, readAccount } from './records.js';
import {
  readSettings,
  updateSettings,
  type SettingsInput,
  type SettingsView,
} from './settings.js';

export interface AccountingServiceDeps {
  readonly database: DatabaseManager;
  readonly registry: DocumentRegistry;
  readonly numbering: () => NumberingService;
  readonly audit: () => AuditService | undefined;
  readonly authz: () => AppAuthorization;
  readonly organization: () => OrganizationService;
  readonly ledger: AccountingLedger;
  /** The company or Accounts Settings were saved: whoever caches them (the posting path) forgets them. */
  readonly changed?: () => void;
}

/** A chart template as the picker lists it. */
export interface ChartTemplateSummary {
  readonly key: string;
  readonly name: string;
  readonly countryCode: string | null;
  readonly accounts: number;
}

/** The date in the company's time zone, `YYYY-MM-DD`. */
const todayIn = (at: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: NUMBERING_TIME_ZONE }).format(
    at,
  );

/** The lists the settings forms and the report filters pick from (`GET /api/accounting/options/:kind`). */
export type AccountingOptionKind =
  | 'account'
  | 'costCenter'
  | 'paymentTermsTemplate'
  | 'customer'
  | 'supplier'
  | 'customerGroup'
  | 'supplierGroup'
  | 'territory';

const OPTION_TABLES: Readonly<Record<AccountingOptionKind, string>> = {
  account: 'accounts',
  costCenter: 'costCenters',
  paymentTermsTemplate: 'paymentTermsTemplates',
  customer: 'customers',
  supplier: 'suppliers',
  customerGroup: 'customerGroups',
  supplierGroup: 'supplierGroups',
  territory: 'territories',
};

/** What the accounting module needs of the database, in one place: company, settings, chart loading, merge, schedule. */
export class AccountingService {
  /** Where the charts are read from; the tests point it at a small fixture. */
  private chartsFrom: string | undefined;

  constructor(private readonly deps: AccountingServiceDeps) {}

  /** Reads the chart templates from `directory` instead of `server/accounting/charts`; returns the way back. */
  useChartsDirectory(directory: string): () => void {
    this.chartsFrom = directory;
    return () => {
      if (this.chartsFrom === directory) this.chartsFrom = undefined;
    };
  }

  private get connection() {
    return this.deps.database.connection();
  }

  private type(key: string): DocumentType {
    const type = this.deps.registry.get(key);
    if (!type) throw new Error(`The document type ${key} is not registered.`);
    return type;
  }

  private async roles(): Promise<ReadonlySet<string>> {
    return new Set(
      (await this.deps.authz().permissionSets.list()).map((set) => set.key),
    );
  }

  /** What the empty accounting cells of a party, item or group take (`inherited.ts`); `group` is its group, when it has one. */
  inherited(
    type: InheritedType,
    group: string | null,
  ): Promise<InheritedValues> {
    return readInherited(this.connection, type, group);
  }

  company(): Promise<CompanyView> {
    return readCompany(this.connection);
  }

  async updateCompany(
    userId: string,
    input: CompanyInput,
  ): Promise<CompanyView> {
    // Reads that must not run inside the transaction (SQLite holds one connection).
    const roles = await this.roles();
    const charts = new Set(listChartKeys(this.chartsFrom));
    const costCenterType = this.type('costCenter');
    const result = await this.connection.transaction((tx) =>
      updateCompany(tx, input, {
        userId,
        roles,
        charts,
        ledger: this.deps.ledger.current,
        audit: this.deps.audit(),
        costCenterType,
      }),
    );
    this.deps.changed?.();
    return result.after;
  }

  settings(): Promise<SettingsView> {
    return readSettings(this.connection);
  }

  /**
   * `get_dimensions` (accounting_dimension.py): the dimensions a voucher screen shows, by slot, with the company's defaults
   * (docs/design/accounting-fields/gd2-so-ky-chieu.md 2.1). A disabled dimension is listed with `active: false`: its values are
   * in the ledger and the reports still name it.
   */
  async dimensions(): Promise<{
    enabled: boolean;
    dimensions: DimensionInfo[];
  }> {
    const settings = await readSettings(this.connection);
    return {
      enabled: settings.enableAccountingDimensions,
      dimensions: await readDimensions(this.connection),
    };
  }

  async updateSettings(
    userId: string,
    input: SettingsInput,
  ): Promise<SettingsView> {
    const roles = await this.roles();
    const result = await this.connection.transaction((tx) =>
      updateSettings(tx, input, { userId, roles, audit: this.deps.audit() }),
    );
    this.deps.changed?.();
    return result.after;
  }

  /**
   * Whether the user may change an account's frozen flag: anyone when the company names no role
   * (`role_allowed_for_frozen_entries`), else the people who hold it (account.py 306 to 313, `validate_frozen_accounts_modifier`).
   */
  async mayFreeze(userId: string): Promise<boolean> {
    const role = (await this.company()).roleAllowedForFrozenEntries;
    if (!role) return true;
    const snapshot = await this.deps.organization().snapshot();
    return (await roleHolders(this.deps.authz(), snapshot, role)).has(userId);
  }

  /** Whether the person holds the role (the posting path asks it for the role allowed to write frozen entries). */
  async holdsRole(userId: string, role: string): Promise<boolean> {
    const snapshot = await this.deps.organization().snapshot();
    return (await roleHolders(this.deps.authz(), snapshot, role)).has(userId);
  }

  /**
   * The picker of the company page: ledger accounts (or cost centres) in use, by number, name or code, twenty at a time; `ids`
   * names the ones the form already holds, in use or not. Accounts are limited to the company's currency or none, as
   * `validate_default_accounts` asks (company.py 364 to 418).
   */
  async options(
    kind: AccountingOptionKind,
    input: {
      readonly search?: string;
      readonly ids?: readonly string[];
      /** An account's use and root, the filters of company.js `setup_queries` (stored keys: `receivable`, `expense`). */
      readonly accountType?: readonly string[];
      readonly rootType?: readonly string[];
    },
  ): Promise<
    {
      id: string;
      code: string;
      name: string;
      active: boolean;
      number?: string | null;
      /** An account's root (`asset`, `liability`, …), so the picker colours its number. */
      rootType?: string | null;
    }[]
  > {
    const connection = this.connection;
    const table = OPTION_TABLES[kind];
    let query = connection.query
      .selectFrom(table)
      .select(
        kind === 'account'
          ? ['id', 'code', 'name', 'active', 'accountNumber', 'rootType']
          : kind === 'costCenter'
            ? ['id', 'code', 'name', 'active', 'costCenterNumber']
            : ['id', 'code', 'name', 'active'],
      );
    if (input.ids?.length) query = query.where('id', 'in', [...input.ids]);
    else {
      query = query.where('active', '=', true);
      if (kind === 'account' || kind === 'costCenter')
        query = query.where('isGroup', '=', false);
      if (kind === 'account') {
        const currency = (await this.company()).defaultCurrency;
        query = query.where((eb) =>
          eb.or([
            eb('accountCurrency', 'is', null),
            eb('accountCurrency', '=', currency),
          ]),
        );
        if (input.accountType?.length)
          query = query.where('accountType', 'in', [...input.accountType]);
        if (input.rootType?.length)
          query = query.where('rootType', 'in', [...input.rootType]);
      }
      for (const word of searchWords(input.search))
        query = query.where('searchText', 'like', `%${word}%`);
      query =
        kind === 'account' || kind === 'costCenter'
          ? query.orderBy('lft').limit(20)
          : query.orderBy('name').limit(20);
    }
    const rows = await query.execute<Record<string, unknown>>();
    return rows.map((row) => ({
      id: String(row.id),
      code: asString(row.code),
      name: String(row.name),
      active: row.active === true || row.active === 1 || row.active === '1',
      // The picker draws the number in a column of its own, left of the name.
      ...(kind === 'account' || kind === 'costCenter'
        ? {
            number:
              ((kind === 'account'
                ? row.accountNumber
                : row.costCenterNumber) as string | null) || null,
          }
        : {}),
      ...(kind === 'account'
        ? { rootType: (row.rootType as string | null) || null }
        : {}),
    }));
  }

  /**
   * What loading a chart would replace: how many accounts and cost centres there are, and whether any entry names them
   * (then the chart cannot be replaced, company.py 457 `check_if_transactions_exist`).
   */
  async chartStatus(): Promise<{
    accounts: number;
    costCenters: number;
    hasEntries: boolean;
    chartOfAccounts: string | null;
    createChartOfAccountsBasedOn: string | null;
  }> {
    const connection = this.connection;
    const count = async (table: string): Promise<number> => {
      const row = await connection.query
        .selectFrom(table)
        .select((eb) => [eb.fn.countAll().as('total')])
        .executeTakeFirst<Record<string, unknown>>();
      return Number(row?.total ?? 0);
    };
    const accounts = await count('accounts');
    const costCenters = await count('costCenters');
    const hasEntries = await this.deps.ledger.current.hasAnyEntries(connection);
    return {
      accounts,
      costCenters,
      hasEntries,
      chartOfAccounts: (await this.company()).chartOfAccounts,
      createChartOfAccountsBasedOn: (await this.company())
        .createChartOfAccountsBasedOn,
    };
  }

  /** The tree a shipped chart would create and what stops it, without writing anything. */
  previewTemplate(key: string): ChartPreview {
    const template = listChartTemplates(this.chartsFrom).find(
      (item) => item.key === key,
    );
    if (!template)
      throw new AccountingError(
        'ACCOUNTING_CHART_UNKNOWN_TEMPLATE',
        `${key} is not a chart of accounts of this application.`,
        'template',
      );
    return previewTemplate(template.tree, template.defaults);
  }

  /** The same for an uploaded CSV or Excel file: every problem with its line, nothing written. */
  async previewFile(file: {
    readonly name: string;
    readonly content: Uint8Array;
  }): Promise<ChartPreview> {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.csv'))
      return previewRows(parseCsv(Buffer.from(file.content).toString('utf8')));
    if (lower.endsWith('.xlsx')) {
      try {
        return previewRows(await rowsOfWorkbook(file.content));
      } catch (error) {
        if (error instanceof AccountingError) return fileProblem('notWorkbook');
        throw error;
      }
    }
    return fileProblem('type');
  }

  /**
   * The accounts of the current chart that the chart's own defaults file would put in each empty company column
   * (docs/design/accounting-ui.md, "Bộ nạp gợi ý 5111"): by account number, ledger accounts in use only.
   */
  async suggestions(): Promise<
    Record<string, { id: string; number: string; name: string }>
  > {
    const key = (await this.company()).chartOfAccounts;
    const template = key
      ? listChartTemplates(this.chartsFrom).find((item) => item.key === key)
      : undefined;
    if (!template) return {};
    const numbers = Object.values(template.defaults);
    if (!numbers.length) return {};
    const rows = await this.connection.query
      .selectFrom('accounts')
      .select(['id', 'name', 'accountNumber'])
      .where('accountNumber', 'in', numbers)
      .where('isGroup', '=', false)
      .where('active', '=', true)
      .execute<Record<string, unknown>>();
    const byNumber = new Map(
      rows.map((row) => [String(row.accountNumber), row]),
    );
    const out: Record<string, { id: string; number: string; name: string }> =
      {};
    for (const [column, number] of Object.entries(template.defaults)) {
      const row = byNumber.get(number);
      if (row)
        out[column] = {
          id: String(row.id),
          number,
          name: String(row.name),
        };
    }
    return out;
  }

  charts(): ChartTemplateSummary[] {
    return listChartTemplates(this.chartsFrom).map((template) => ({
      key: template.key,
      name: template.name,
      countryCode: template.countryCode,
      accounts: flatten(template.tree).length,
    }));
  }

  /** Loads a template shipped with the app (`server/accounting/charts/<key>.json`). */
  loadTemplate(
    userId: string,
    key: string,
    receipt?: OperationReceipt,
  ): Promise<ChartLoadResult> {
    const template = listChartTemplates(this.chartsFrom).find(
      (item) => item.key === key,
    );
    if (!template)
      throw new AccountingError(
        'ACCOUNTING_CHART_UNKNOWN_TEMPLATE',
        `${key} is not a chart of accounts of this application.`,
        'template',
      );
    return this.load(
      userId,
      {
        key,
        tree: template.tree,
        defaults: template.defaults,
        ...(template.taxes ? { taxes: template.taxes } : {}),
      },
      { operation: `accounting.chartLoad:${key}`, input: { template: key } },
      receipt,
    );
  }

  /** Loads a chart from an uploaded CSV or Excel file of the importer's eight columns. */
  async loadFile(
    userId: string,
    file: { readonly name: string; readonly content: Uint8Array },
    receipt?: OperationReceipt,
  ): Promise<ChartLoadResult> {
    const lower = file.name.toLowerCase();
    const rows = lower.endsWith('.csv')
      ? parseCsv(Buffer.from(file.content).toString('utf8'))
      : lower.endsWith('.xlsx')
        ? await rowsOfWorkbook(file.content)
        : undefined;
    if (!rows)
      throw new AccountingError(
        'ACCOUNTING_CHART_FILE',
        'Upload a .csv or .xlsx file.',
        'file',
      );
    const tree = chartFromRows(rows);
    return this.load(
      userId,
      { key: null, tree, defaults: {} },
      {
        operation: 'accounting.chartLoad:file',
        input: { name: file.name, size: file.content.byteLength },
      },
      receipt,
    );
  }

  private async load(
    userId: string,
    source: {
      key: string | null;
      tree: readonly ChartNode[];
      defaults: Readonly<Record<string, string>>;
      taxes?: TaxSeed;
    },
    call: { operation: string; input: unknown },
    receipt?: OperationReceipt,
  ): Promise<ChartLoadResult> {
    const connection = this.connection;
    const withReceipt = receiptCall(receipt, call);
    const prior = await replayReceipt<ChartLoadResult>(connection, withReceipt);
    if (prior) return prior.data;
    const numbering = this.deps.numbering();
    // The numbers are planned before the transaction and issued inside it (numbering.md).
    const accountPlan = await numbering.plan('account', {});
    const costCenterPlan = await numbering.plan('costCenter', {});
    const taxPlans = {
      sales: await numbering.plan('salesTaxesAndChargesTemplate', {}),
      purchase: await numbering.plan('purchaseTaxesAndChargesTemplate', {}),
      item: await numbering.plan('itemTaxTemplate', {}),
    };
    const taxTypes = {
      sales: this.type('salesTaxesAndChargesTemplate'),
      purchase: this.type('purchaseTaxesAndChargesTemplate'),
      item: this.type('itemTaxTemplate'),
    };
    const accountType = this.type('account');
    const costCenterType = this.type('costCenter');
    return transactionUnder(connection, withReceipt, async (tx) => {
      await lockTree(await treeSql(tx, accountType));
      await lockTree(await treeSql(tx, costCenterType));
      return loadChart(tx, source, {
        userId,
        ledger: this.deps.ledger.current,
        audit: this.deps.audit(),
        numbering,
        accountPlan,
        costCenterPlan,
        accountType,
        costCenterType,
        taxes: { plans: taxPlans, types: taxTypes },
      });
    });
  }

  /**
   * `merge_account` (account.py 669 to 720): `fromId` goes and `intoId` takes its place: its children, and the company
   * columns that held it. Both must be the same kind of account (group or ledger, root type, currency; a ledger account also
   * the same account type). The general ledger's entries move with it when B4 builds them.
   */
  async mergeAccounts(
    fromId: string,
    intoId: string,
    receipt?: OperationReceipt,
  ): Promise<{ id: string }> {
    const connection = this.connection;
    const call = receiptCall(receipt, {
      operation: `accounting.accountMerge:${fromId}`,
      input: { fromId, intoId },
    });
    const prior = await replayReceipt<{ id: string }>(connection, call);
    if (prior) return prior.data;
    const type = this.type('account');
    return transactionUnder(connection, call, async (tx) => {
      const sql = await treeSql(tx, type);
      await lockTree(sql);
      const merge = (message: string) =>
        new AccountingError('ACCOUNTING_ACCOUNT_MERGE', message, 'into');
      if (fromId === intoId)
        throw merge('An account cannot be merged into itself.');
      const old = await readAccount(tx, fromId);
      const next = await readAccount(tx, intoId);
      if (!old || !next) throw merge('The account does not exist.');
      if (!old.parentAccount)
        throw new AccountingError(
          'ACCOUNTING_ACCOUNT_ROOT_NOT_EDITABLE',
          'A root account cannot be merged.',
          'from',
        );
      if (
        old.isGroup !== next.isGroup ||
        old.rootType !== next.rootType ||
        (old.accountCurrency ?? '') !== (next.accountCurrency ?? '') ||
        (!old.isGroup && (old.accountType ?? '') !== (next.accountType ?? ''))
      )
        throw merge(
          'Merging is only possible if both accounts have the same group flag, root type, currency and, for ledger accounts, account type.',
        );
      // account.py 669 to 720 renames the link: the ledger lines and the payment ledger rows follow the merged account.
      const rawKnex = await tx.client<Knex>();
      for (const table of ['gl_entries', 'payment_ledger_entries'])
        await rawKnex(table)
          .where('account', fromId)
          .update({ account: intoId });
      const oldNode = (await readNode(sql, fromId))!;
      const nextNode = (await readNode(sql, intoId))!;
      // The new account sits inside the old one (or directly below it): it goes up first, so the branch can move under it.
      if (nextNode.lft > oldNode.lft && nextNode.rgt < oldNode.rgt) {
        await moveNode(sql, nextNode, old.parentAccount);
        await tx.query
          .updateTable('accounts')
          .set({
            parentAccount: old.parentAccount,
            oldParent: old.parentAccount,
          })
          .where('id', '=', intoId)
          .execute();
      }
      const children = (
        await tx.query
          .selectFrom('accounts')
          .select(['id'])
          .where('parentAccount', '=', fromId)
          .execute<{ id: string }>()
      ).map((row) => row.id);
      for (const child of children) {
        await moveNode(sql, (await readNode(sql, child))!, intoId);
        await tx.query
          .updateTable('accounts')
          .set({ parentAccount: intoId, oldParent: intoId })
          .where('id', '=', child)
          .execute();
      }
      for (const field of COMPANY_ACCOUNT_FIELDS)
        await tx.query
          .updateTable('companies')
          .set({ [field]: intoId })
          .where(field, '=', fromId)
          .execute();
      const gone = (await readNode(sql, fromId))!;
      await tx.query.deleteFrom('accounts').where('id', '=', fromId).execute();
      await closeGap(sql, gone);
      await this.deps.audit()?.record(tx, {
        category: 'admin',
        action: 'accounting.accountMerge',
        objectType: 'account',
        objectId: intoId,
        objectLabel: next.name,
        changes: {
          fields: { merged: { from: old.name, to: next.name } },
        },
      });
      return { id: intoId };
    });
  }

  /**
   * The schedule's job (`auto_create_fiscal_year`): any process may run it, it runs daily, and a year that exists is skipped,
   * so two processes that run it together make each year once (the unique name decides).
   */
  autoCreateFiscalYear(at: Date = new Date()): Promise<AutoCreated> {
    return autoCreateFiscalYears(
      this.connection,
      this.type('fiscalYear'),
      todayIn(at),
    );
  }
}

export const accountingServiceToken: ServiceToken<AccountingService> =
  createServiceToken<AccountingService>('erp2.accounting.service');
