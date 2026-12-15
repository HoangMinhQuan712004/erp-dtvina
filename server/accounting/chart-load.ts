import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import type { AuditService } from '../audit/service.js';
import type { DocumentType } from '../documents/registry.js';
import { searchTextOf } from '../documents/search.js';
import { assertChartComplete, type ChartNode } from './chart.js';
import { ensureStockEntryTypeDefaults } from '../stock/entry-types.js';
import { applyChartMasters, type ChartMasters } from './chart-masters.js';
import {
  COMPANY_ACCOUNT_FIELDS,
  DEFAULT_ACCOUNT_BY_TYPE,
  reportTypeOf,
} from './constants.js';
import { AccountingError } from './errors.js';
import type { LedgerProbe } from './ledger.js';
import { asString, forgetCompanyRow, readCompanyRow, text } from './records.js';
import {
  createTaxTemplates,
  releaseAccountReferences,
  type TaxSeed,
  type TaxSetupContext,
} from './taxes-setup.js';

/**
 * Loads a chart of accounts into the tables, as ERPNext's `create_charts` and `set_default_accounts` do
 * (company.py 745 to 760, 859; chart_of_accounts.py 14 to 74): the old accounts go (only when no entry names any,
 * company.py `check_if_transactions_exist`), the new tree is written with its nested-set numbers in one pass, the root and
 * "Chính" cost centres are made (company.py 859 `create_default_cost_center`) and the company's default accounts are filled.
 */

export interface ChartSource {
  /** The template's key (`vn_tt99_2025`), or null for an uploaded file. */
  readonly key: string | null;
  readonly tree: readonly ChartNode[];
  /** `<Company column>` → account number; from the template's defaults file. */
  readonly defaults: Readonly<Record<string, string>>;
  /** The tax templates made with the chart (`<key>.taxes.json`); an uploaded file has none. */
  readonly taxes?: TaxSeed;
  /** The catalog rows tied to accounts (`<key>.masters.json`); an uploaded file has none. */
  readonly masters?: ChartMasters;
}

export interface ChartLoadContext {
  readonly userId: string;
  readonly ledger: LedgerProbe;
  readonly audit: AuditService | undefined;
  readonly accountType: DocumentType;
  readonly costCenterType: DocumentType;
  /** The types of the tax templates the chart makes. */
  readonly taxes: Pick<TaxSetupContext, 'types'>;
}

export interface ChartLoadResult {
  readonly accounts: number;
  readonly costCenters: number;
  /** The company columns that got an account. */
  readonly defaultsSet: readonly string[];
  /** Columns the defaults file named whose account is not in the chart or is a group (left empty). */
  readonly defaultsMissing: readonly string[];
  /** The tax templates made with the chart, and the ones left alone (a template of that name exists). */
  readonly taxTemplates: {
    readonly created: readonly string[];
    readonly skipped: readonly string[];
  };
  /** Per `<key>.masters.json` key, the names of the rows given an account; keys no handler knows are in `unknownMasters`. */
  readonly masters: Readonly<Record<string, readonly string[]>>;
  readonly unknownMasters: readonly string[];
}

interface Row extends Record<string, unknown> {
  id: string;
}

const CHUNK = 100;

async function insertAll(
  tx: DatabaseConnection,
  table: string,
  rows: readonly Row[],
): Promise<void> {
  for (let at = 0; at < rows.length; at += CHUNK)
    await tx.query
      .insertInto(table)
      .values(rows.slice(at, at + CHUNK))
      .execute();
}

export async function loadChart(
  tx: DatabaseConnection,
  source: ChartSource,
  context: ChartLoadContext,
): Promise<ChartLoadResult> {
  // company.py 457 `check_if_transactions_exist`: a chart is only loaded into a company with no entry.
  if (await context.ledger.hasAnyEntries(tx))
    throw new AccountingError(
      'ACCOUNTING_CHART_HAS_ENTRIES',
      'The chart cannot be replaced: the company already has transactions.',
    );
  // erp2 asks the five roots and the mandatory account types of every chart, from a file shipped with the app too.
  assertChartComplete(source.tree);

  const company = await readCompanyRow(tx);
  const currency = asString(company.defaultCurrency, 'VND');
  const companyName = asString(company.companyName);
  const now = new Date();
  const common = {
    active: true,
    ownerId: context.userId,
    createdById: context.userId,
    updatedById: context.userId,
    createdAt: now,
    updatedAt: now,
  };

  // The company names no account or cost centre while they are replaced.
  const cleared: Record<string, null> = {
    roundOffCostCenter: null,
    costCenter: null,
    depreciationCostCenter: null,
  };
  for (const field of COMPANY_ACCOUNT_FIELDS) cleared[field] = null;
  await tx.query
    .updateTable('companies')
    .set(cleared)
    .where('id', '=', 'main')
    .execute();
  forgetCompanyRow(tx);
  // What names an account or a cost centre goes first: the tax templates, the modes of payment's accounts, the party rows.
  await releaseAccountReferences(tx);
  await tx.query.deleteFrom('costCenters').allowAllRows().execute();
  await tx.query.deleteFrom('accounts').allowAllRows().execute();

  // The accounts, depth first: a node's `lft` is the counter when it is reached, its `rgt` when it is left, as
  // `rebuild_tree` numbers (nestedset.py 193 to 249); the roots follow one another.
  const rows: Row[] = [];
  let counter = 1;
  const walk = async (
    nodes: readonly ChartNode[],
    parent: string | null,
  ): Promise<void> => {
    for (const node of nodes) {
      const id = randomUUID();
      const row: Row = {
        id,
        // The account's name is `number - name` (account.py `autoname`), as the code of a catalog named by its fields.
        code: node.accountNumber
          ? `${node.accountNumber} - ${node.name}`
          : node.name,
        ...common,
        name: node.name,
        accountNumber: node.accountNumber,
        rootType: node.rootType,
        reportType: reportTypeOf(node.rootType),
        accountCurrency: node.accountCurrency ?? currency,
        accountType: node.accountType,
        accountCategory: node.accountCategory ?? null,
        taxRate: node.taxRate,
        freezeAccount: 'no',
        balanceMustBe: node.balanceMustBe ?? null,
        isGroup: node.isGroup,
        parentAccount: parent,
        lft: counter,
        rgt: 0,
        oldParent: parent,
      };
      counter += 1;
      rows.push(row);
      await walk(node.children, id);
      row.rgt = counter;
      counter += 1;
    }
  };
  await walk(source.tree, null);
  for (const row of rows)
    row.searchText = searchTextOf(context.accountType, row);
  await insertAll(tx, 'accounts', rows);

  // company.py 859 `create_default_cost_center`: the company's cost centre, with "Chính" under it.
  const rootCenter: Row = {
    id: randomUUID(),
    code: companyName,
    ...common,
    name: companyName,
    costCenterNumber: null,
    isGroup: true,
    parentCostCenter: null,
    lft: 1,
    rgt: 4,
    oldParent: null,
  };
  const mainCenter: Row = {
    id: randomUUID(),
    code: 'Chính',
    ...common,
    name: 'Chính',
    costCenterNumber: null,
    isGroup: false,
    parentCostCenter: rootCenter.id,
    lft: 2,
    rgt: 3,
    oldParent: rootCenter.id,
  };
  for (const row of [rootCenter, mainCenter])
    row.searchText = searchTextOf(context.costCenterType, row);
  await insertAll(tx, 'costCenters', [rootCenter, mainCenter]);

  // Default accounts. By account type, the first ledger account of the chart (company.py 745 to 760); then the columns the
  // chart's defaults file names by account number (ERPNext finds those by English name, which a Vietnamese chart has not).
  const found: Record<string, string> = {};
  const leaves = rows
    .filter((row) => !row.isGroup)
    .sort((a, b) => Number(a.lft) - Number(b.lft));
  for (const [column, type] of Object.entries(DEFAULT_ACCOUNT_BY_TYPE)) {
    const row = leaves.find((item) => item.accountType === type);
    if (row) found[column] = row.id;
  }
  const missing: string[] = [];
  const byNumber = new Map(
    rows
      .filter((row) => text(row.accountNumber))
      .map((row) => [String(row.accountNumber), row]),
  );
  for (const [column, number] of Object.entries(source.defaults)) {
    const row = byNumber.get(number);
    if (row && !row.isGroup && COMPANY_ACCOUNT_FIELDS.includes(column))
      found[column] = row.id;
    else missing.push(column);
  }
  await tx.query
    .updateTable('companies')
    .set({
      ...found,
      costCenter: mainCenter.id,
      roundOffCostCenter: mainCenter.id,
      // ERPNext's company setup books depreciation to the default cost centre too.
      depreciationCostCenter: mainCenter.id,
      chartOfAccounts: source.key,
      // `validate_coa_input`: a chart from a file is a custom one but the company is still "Standard Template" (company.py 664).
      createChartOfAccountsBasedOn: 'standardTemplate',
      updatedById: context.userId,
      updatedAt: now,
    })
    .where('id', '=', 'main')
    .execute();
  forgetCompanyRow(tx);

  // The tax templates of the chart, as ERPNext makes them when it sets a company up (taxes_setup.py 12 to 31).
  const taxTemplates = source.taxes
    ? await createTaxTemplates(tx, source.taxes, {
        userId: context.userId,
        ...context.taxes,
        accounts: new Map(
          [...byNumber]
            .filter(([, row]) => !row.isGroup)
            .map(([number, row]) => [number, row.id]),
        ),
        costCenter: mainCenter.id,
      })
    : { created: [], skipped: [] };

  // The catalog rows tied to accounts (the modes of payment...), pointed at the accounts just made.
  const masters = source.masters
    ? await applyChartMasters(tx, source.masters, {
        userId: context.userId,
        accounts: new Map(
          [...byNumber]
            .filter(([, row]) => !row.isGroup)
            .map(([number, row]) => [number, row.id]),
        ),
      })
    : { applied: {}, unknown: [] };

  // The types of stock entry the chart's circular gives an account to (K2s).
  await ensureStockEntryTypeDefaults(tx, source.key);

  const result: ChartLoadResult = {
    accounts: rows.length,
    costCenters: 2,
    defaultsSet: Object.keys(found),
    defaultsMissing: missing,
    taxTemplates,
    masters: masters.applied,
    unknownMasters: masters.unknown,
  };
  await context.audit?.record(tx, {
    category: 'admin',
    action: 'accounting.chartLoad',
    objectType: 'accounting.chart',
    objectId: source.key ?? 'file',
    objectLabel: source.key ?? 'file',
    changes: {
      fields: {
        accounts: { from: null, to: result.accounts },
        chartOfAccounts: {
          from: company.chartOfAccounts ?? null,
          to: source.key,
        },
        defaultsSet: { from: null, to: result.defaultsSet },
        ...(missing.length
          ? { defaultsMissing: { from: null, to: missing } }
          : {}),
        ...(taxTemplates.created.length
          ? { taxTemplates: { from: null, to: taxTemplates.created } }
          : {}),
      },
    },
  });
  return result;
}
