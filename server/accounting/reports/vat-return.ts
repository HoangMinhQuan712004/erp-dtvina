import { createHash, randomUUID } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

import {
  GL,
  ReportError,
  costCentersWithChildren,
  loadAccounts,
  money,
  rowsOf,
  str,
  sumOf,
  type ReportContext,
} from './shared.js';
import {
  RATE_GROUPS,
  type RateGroup,
  type StatementKind,
} from './tax-statement.js';

/**
 * R8, the VAT return 01/GTGT (docs/design/accounting-fields/gd2-bao-cao.md, section 7; B16 part 2). ERPNext has no such return; the
 * figures come from the approved invoices, split by VAT group as the invoice list by VAT rate (`taxStatement`) splits them, in ONE
 * `GROUP BY` statement for each side ({@link taxGroups}) so the cost does not grow with the invoices a month holds.
 *
 * A figure is "calculated" (from the invoices), "manual" (typed: no source), "previous" ([22], the [43] of the locked return of the
 * period before) or "derived" (a formula of the others). A calculated figure may carry an adjustment whose reason is required; the
 * final value is calculated + adjustment. Finalizing writes a locked `accounting_report_runs` row (`report = 'vatReturn'`, the result
 * with its hash, the `manual` entries) and is the only thing that needs `accounting.reports` `finalizeTaxReturn`.
 */
export const VAT_REPORT = 'vatReturn';

export type PeriodKind = 'month' | 'quarter';

export interface VatPeriod {
  readonly periodKind: PeriodKind;
  readonly year: number;
  /** 1 to 12 for a month, 1 to 4 for a quarter. */
  readonly period: number;
}

export interface VatManual {
  /** Indicators with no source ([32b], [37], [38], [39a], [40b], [42]) and [22] when there is no previous return. */
  readonly entries?: Readonly<Record<string, number>> | undefined;
  /** An adjustment of a calculated indicator, with the reason. */
  readonly adjustments?:
    Readonly<Record<string, { amount: number; reason: string }>> | undefined;
}

export interface VatInput extends VatPeriod {
  readonly amendment: number;
  readonly manual?: VatManual | undefined;
  /** For viewing only: finalizing needs it empty (one tax code for the whole company). */
  readonly costCenters?: readonly string[] | undefined;
}

export interface GroupFigure {
  readonly invoices: number;
  readonly taxable: number;
  readonly tax: number;
}

export interface GroupFigures {
  readonly groups: Readonly<Record<RateGroup, GroupFigure>>;
  /** The tax of the lines that may be deducted (purchase only). */
  readonly deductibleTax: number;
  /** The imported part (purchase only). */
  readonly imported: { readonly taxable: number; readonly tax: number };
  readonly invoices: number;
}

const CALCULATED = [
  '23',
  '24',
  '23a',
  '24a',
  '25',
  '26',
  '29',
  '30',
  '31',
  '32',
  '32a',
  '33',
  '34a',
];
const MANUAL_ONLY = ['32b', '37', '38', '39a', '40b', '42'];
const ENTRY_KEYS = [...MANUAL_ONLY, '22'];

const emptyFigure = (): GroupFigure => ({ invoices: 0, taxable: 0, tax: 0 });

const TABLES = {
  sales: {
    header: 'sales_invoices',
    items: 'sales_invoice_items',
    details: 'sales_invoice_item_wise_tax_details',
  },
  purchase: {
    header: 'purchase_invoices',
    items: 'purchase_invoice_items',
    details: 'purchase_invoice_item_wise_tax_details',
  },
};

/**
 * The groups of the approved invoices of the period in one statement. Same filters and same rules as `taxStatement`: the group is the
 * `vatKind` of the item tax template, else the rate of the line from the item-wise tax details; a return is a negative amount. The
 * purchase side also reads the deductible tax (`vat_deductible` of the tax row) and the imported part (`is_import`).
 */
export async function taxGroups(
  ctx: ReportContext,
  filters: {
    kind: StatementKind;
    from: string;
    to: string;
    costCenters?: readonly string[] | undefined;
  },
): Promise<GroupFigures> {
  const { knex } = ctx;
  const t = TABLES[filters.kind];
  const purchase = filters.kind === 'purchase';
  const costIds = filters.costCenters?.length
    ? await costCentersWithChildren(ctx, filters.costCenters)
    : null;
  const scope = knex(`${t.header} as h`)
    .select('h.id')
    .where('h.status', 'approved')
    .where('h.is_opening', false)
    .where('h.posting_date', '>=', filters.from)
    .where('h.posting_date', '<=', filters.to);
  if (costIds) scope.whereIn('h.cost_center', costIds);
  const scopeSql = scope.toSQL();
  // The same conditions on the header written out, so the main statement reads the headers once, not through `IN`.
  const filterSql = `h.status = ? AND h.is_opening = ? AND h.posting_date >= ? AND h.posting_date <= ?${
    costIds
      ? ` AND h.cost_center IN (${costIds.map(() => '?').join(', ')})`
      : ''
  }`;
  const filterBindings = [
    'approved',
    false,
    filters.from,
    filters.to,
    ...(costIds ?? []),
  ];
  const unwrap = (r: unknown): unknown =>
    Array.isArray(r) ? r : ((r as { rows: unknown[] }).rows ?? r);
  const run = (sql: string, bindings: unknown[]) =>
    rowsOf(knex.raw(sql, bindings as never[]).then(unwrap));
  const kind = (rate: string): string =>
    `CASE WHEN v.vat_kind = 'exempt' THEN 'exempt' WHEN v.vat_kind = 'notDeclared' THEN 'notDeclared' WHEN v.vat_kind = 'outOfScope' THEN 'outOfScope' WHEN ROUND(COALESCE(${rate}, 0), 4) = 0 THEN 'rate0' WHEN ROUND(${rate}, 4) = 5 THEN 'rate5' WHEN ROUND(${rate}, 4) = 8 THEN 'rate8' WHEN ROUND(${rate}, 4) = 10 THEN 'rate10' ELSE 'other' END`;
  const imp = purchase
    ? ', COALESCE(SUM(CASE WHEN h.is_import = ? THEN i.base_net_amount ELSE 0 END), 0) AS imp_taxable, COALESCE(SUM(CASE WHEN h.is_import = ? THEN COALESCE(k.amount, 0) ELSE 0 END), 0) AS imp_tax'
    : '';
  const outer = `SELECT grp, SUM(lines) AS lines, COUNT(*) AS invoices, SUM(taxable) AS taxable, SUM(tax) AS tax${
    purchase ? ', SUM(imp_taxable) AS imp_taxable, SUM(imp_tax) AS imp_tax' : ''
  } FROM`;
  // The fast statement joins each line to its detail row (an invoice line has one: the VAT row) and groups by invoice and group, then by
  // group. A line with two detail rows (two tax rows) would be counted twice, so the guard below looks for one first and, if there is,
  // the exact statement adds the rates of the rows of a line before it takes the group (as `taxStatement` does), at the price of one more
  // pass over the detail lines.
  const fast = `${outer} (SELECT h.id AS id, COUNT(*) AS lines, ${kind('k.rate')} AS grp, COALESCE(SUM(i.base_net_amount), 0) AS taxable, COALESCE(SUM(k.amount), 0) AS tax${imp} FROM ${t.header} h JOIN ${t.items} i ON i.document_id = h.id LEFT JOIN item_tax_templates v ON v.id = i.item_tax_template LEFT JOIN ${t.details} k ON k.document_id = i.document_id AND k.item_row = CAST(i.sort + 1 AS VARCHAR(64)) WHERE ${filterSql} GROUP BY h.id, ${kind('k.rate')}) per_invoice GROUP BY grp`;
  const fastBindings = [...(purchase ? [true, true] : []), ...filterBindings];
  // The number of lines the invoices have: the fast statement counts a line twice when it has two detail rows, so a different count
  // sends the statement to the exact way (one cheap pass, instead of grouping the detail rows to look for a repeat).
  const guard = `SELECT COUNT(*) AS n FROM ${t.items} i JOIN ${t.header} h ON h.id = i.document_id WHERE ${filterSql}`;
  // The tax of the lines that may not be deducted ([24] minus [25]): the rows of `purchase_invoice_taxes` with `vat_deductible` off.
  const notDeducted = purchase
    ? `SELECT COALESCE(SUM(k.amount), 0) AS n FROM ${t.details} k JOIN purchase_invoice_taxes x ON x.document_id = k.document_id AND x.sort + 1 = CAST(k.tax_row AS INTEGER) AND x.vat_deductible = ? JOIN ${t.header} h ON h.id = k.document_id WHERE ${filterSql}`
    : null;
  const [fastRows, guarded] = await Promise.all([
    run(fast, fastBindings),
    run(guard, filterBindings),
  ]);
  const notDeductedRows = notDeducted
    ? await run(notDeducted, [false, ...filterBindings])
    : [];
  let rows = fastRows;
  const joined = fastRows.reduce((sum, row) => sum + Number(row.lines), 0);
  if (joined !== Number(guarded[0]?.n ?? 0)) {
    const detailSql = `SELECT k.document_id AS document_id, CAST(k.item_row AS INTEGER) AS item_no, SUM(k.rate) AS rate, SUM(k.amount) AS amount FROM ${t.details} k WHERE k.document_id IN (${scopeSql.sql}) GROUP BY k.document_id, CAST(k.item_row AS INTEGER)`;
    const exact = `${outer} (SELECT h.id AS id, COUNT(*) AS lines, ${kind('d.rate')} AS grp, COALESCE(SUM(i.base_net_amount), 0) AS taxable, COALESCE(SUM(d.amount), 0) AS tax${imp.replaceAll('k.amount', 'd.amount')} FROM ${t.header} h JOIN ${t.items} i ON i.document_id = h.id LEFT JOIN item_tax_templates v ON v.id = i.item_tax_template LEFT JOIN (${detailSql}) d ON d.document_id = i.document_id AND d.item_no = i.sort + 1 WHERE ${filterSql} GROUP BY h.id, ${kind('d.rate')}) per_invoice GROUP BY grp`;
    rows = await run(exact, [
      ...(purchase ? [true, true] : []),
      ...scopeSql.bindings,
      ...filterBindings,
    ]);
  }
  const groups = Object.fromEntries(
    RATE_GROUPS.map((name) => [name, emptyFigure()]),
  ) as Record<RateGroup, GroupFigure>;
  let impTaxable = 0;
  let impTax = 0;
  let invoices = 0;
  for (const row of rows) {
    const name = str(row.grp) as RateGroup;
    groups[name] = {
      invoices: Number(row.invoices),
      taxable: sumOf(row.taxable),
      tax: sumOf(row.tax),
    };
    impTaxable += sumOf(row.imp_taxable);
    impTax += sumOf(row.imp_tax);
    invoices += Number(row.invoices);
  }
  const totalTax = Object.values(groups).reduce((sum, g) => sum + g.tax, 0);
  const deductibleTax = purchase ? totalTax - sumOf(notDeductedRows[0]?.n) : 0;
  return {
    groups,
    deductibleTax: money(deductibleTax),
    imported: { taxable: money(impTaxable), tax: money(impTax) },
    invoices,
  };
}

export interface VatIndicator {
  readonly key: string;
  readonly code: string;
  readonly section: 'A' | 'B' | 'C' | 'D' | 'E';
  readonly label: string;
  /** What the invoices give (null for a figure that has no source). */
  readonly computed: number | null;
  readonly adjustment: number;
  readonly reason: string | null;
  readonly value: number;
  readonly source: 'computed' | 'manual' | 'previous' | 'derived';
}

export interface VatReconciliation {
  readonly key: 'outputTax' | 'inputTax' | 'revenue';
  readonly report: number;
  readonly ledger: number;
  readonly difference: number;
  /** The account numbers, for the words. */
  readonly accounts: readonly string[];
  /** The account ids, for the link into the general ledger. */
  readonly accountIds: readonly string[];
}

export interface VatWarning {
  readonly code: string;
  readonly metadata?: Record<string, unknown>;
}

export interface VatReturnResult {
  readonly kind: 'vatReturn';
  readonly periodKind: PeriodKind;
  readonly year: number;
  readonly period: number;
  readonly amendment: number;
  readonly from: string;
  readonly to: string;
  readonly indicators: readonly VatIndicator[];
  readonly sales: GroupFigures;
  readonly purchase: GroupFigures;
  readonly reconciliation: readonly VatReconciliation[];
  /** What stops finalizing. */
  readonly blockers: readonly VatWarning[];
  readonly warnings: readonly VatWarning[];
  /** The line "Số liệu cần kế toán trưởng soát trước khi nộp" (coordinator's decision 4): the figures the chief accountant checks. */
  readonly review: {
    readonly note: string;
    readonly items: readonly { key: string; why: string }[];
  };
  /** The same period and amendment finalized already. */
  readonly finalized: {
    readonly id: string;
    readonly at: string;
    readonly by: string | null;
  } | null;
  /** The return of the amendment before, to show the change. */
  readonly base: {
    readonly id: string;
    readonly amendment: number;
    readonly indicators: Readonly<Record<string, number>>;
    readonly delta43: number;
  } | null;
}

const pad = (value: number): string => String(value).padStart(2, '0');

export function periodRange(period: VatPeriod): { from: string; to: string } {
  const first =
    period.periodKind === 'month' ? period.period : period.period * 3 - 2;
  const last =
    period.periodKind === 'month' ? period.period : period.period * 3;
  const end = new Date(Date.UTC(period.year, last, 0)).getUTCDate();
  return {
    from: `${period.year}-${pad(first)}-01`,
    to: `${period.year}-${pad(last)}-${pad(end)}`,
  };
}

export function previousPeriod(period: VatPeriod): VatPeriod {
  const size = period.periodKind === 'month' ? 12 : 4;
  return period.period === 1
    ? { ...period, year: period.year - 1, period: size }
    : { ...period, period: period.period - 1 };
}

const keyOf = (period: VatPeriod): string =>
  `${period.periodKind}:${period.year}-${pad(period.period)}`;

export const validPeriod = (period: VatPeriod): boolean =>
  Number.isInteger(period.period) &&
  period.period >= 1 &&
  period.period <= (period.periodKind === 'month' ? 12 : 4);

interface Stored {
  readonly id: string;
  readonly amendment: number;
  readonly createdAt: string;
  readonly createdBy: string | null;
  readonly hash: string;
  readonly result: VatReturnResult;
}

const unpack = (file: unknown): VatReturnResult =>
  JSON.parse(
    gunzipSync(Buffer.from(str(file), 'base64')).toString('utf8'),
  ) as VatReturnResult;

const hashOfResult = (result: unknown): string =>
  createHash('sha256').update(JSON.stringify(result)).digest('hex');

/** The finalized returns of one period, newest amendment first. */
async function storedOf(
  ctx: ReportContext,
  period: VatPeriod,
): Promise<Stored[]> {
  const rows = await rowsOf(
    ctx
      .knex('accounting_report_runs')
      .where('report', VAT_REPORT)
      .where('locked', true)
      .where('template', 'like', `${keyOf(period)}:%`),
  );
  return rows
    .map((row) => {
      const result = unpack(row.result_file);
      return {
        id: str(row.id),
        amendment: result.amendment,
        createdAt: new Date(row.created_at as string).toISOString(),
        createdBy: row.created_by_id ? str(row.created_by_id) : null,
        hash: str(row.result_hash),
        result,
      };
    })
    .sort((a, b) => b.amendment - a.amendment);
}

const LABELS: Readonly<Record<string, [string, VatIndicator['section']]>> = {
  '21': ['No purchases or sales in the period', 'A'],
  '22': ['Input VAT still deductible carried from the last period', 'B'],
  '23': ['Value of goods and services bought', 'C'],
  '24': ['VAT of goods and services bought', 'C'],
  '23a': ['Imported goods and services, value', 'C'],
  '24a': ['Imported goods and services, VAT', 'C'],
  '25': ['Total input VAT deducted in the period', 'C'],
  '26': ['Sold, not subject to VAT', 'D'],
  '27': ['Sold, subject to VAT', 'D'],
  '28': ['VAT of goods and services sold', 'D'],
  '29': ['Sold at 0 %', 'D'],
  '30': ['Sold at 5 %', 'D'],
  '31': ['VAT of 5 %', 'D'],
  '32': ['Sold at 10 % (8 % included)', 'D'],
  '32a': ['Sold, not to be declared or paid', 'D'],
  '32b': ['Not counted in the taxable price', 'D'],
  '33': ['VAT of 10 %', 'D'],
  '34a': ['Sold, out of the scope of VAT law', 'D'],
  '34': ['Total revenue sold', 'D'],
  '35': ['Total VAT of goods sold', 'D'],
  '36': ['VAT arising in the period', 'E'],
  '37': ['Decrease of deductible VAT of earlier periods', 'E'],
  '38': ['Increase of deductible VAT of earlier periods', 'E'],
  '39a': ['VAT handed over, deducted in the period', 'E'],
  '40a': ['VAT to pay of the business in the period', 'E'],
  '40b': ['Input VAT of investment projects offset', 'E'],
  '40': ['VAT still to pay in the period', 'E'],
  '41': ['VAT not yet deducted', 'E'],
  '42': ['VAT asked to be refunded', 'E'],
  '43': ['VAT still deductible carried to the next period', 'E'],
};

function check(manual: VatManual | undefined): void {
  for (const [key, value] of Object.entries(manual?.entries ?? {})) {
    if (!ENTRY_KEYS.includes(key) || !Number.isFinite(value) || value < 0)
      throw new ReportError(
        'ACCOUNTING_VAT_RETURN_BAD_ENTRY',
        `The entry for [${key}] is not valid.`,
        400,
        `manual.entries.${key}`,
      );
  }
  for (const [key, item] of Object.entries(manual?.adjustments ?? {})) {
    if (!CALCULATED.includes(key) || !Number.isFinite(item.amount))
      throw new ReportError(
        'ACCOUNTING_VAT_RETURN_BAD_ENTRY',
        `[${key}] cannot be adjusted.`,
        400,
        `manual.adjustments.${key}`,
      );
    if (item.amount !== 0 && !item.reason.trim())
      throw new ReportError(
        'ACCOUNTING_VAT_RETURN_REASON_REQUIRED',
        `The adjustment of [${key}] needs a reason.`,
        400,
        `manual.adjustments.${key}.reason`,
      );
  }
}

/** The ledger of the period for the accounts of the three checks: 33311, 133 and the revenue accounts, in one statement. */
async function readLedger(ctx: ReportContext, from: string, to: string) {
  const accounts = await loadAccounts(ctx);
  const idsOf = (...prefixes: string[]): string[] =>
    accounts
      .filter(
        (a) =>
          !a.isGroup &&
          a.number &&
          prefixes.some((p) => a.number!.startsWith(p)),
      )
      .map((a) => a.id);
  const output = idsOf('33311');
  const input133 = idsOf('133');
  const revenue = idsOf('511', '515', '711');
  const all = [...output, ...input133, ...revenue];
  const ledger = new Map<string, { debit: number; credit: number }>();
  if (all.length) {
    const lines = await rowsOf(
      ctx
        .knex(GL)
        .select('account')
        .sum({ debit: 'debit', credit: 'credit' })
        .where('is_cancelled', false)
        .whereIn('account', all)
        .where('posting_date', '>=', from)
        .where('posting_date', '<=', to)
        .groupBy('account'),
    );
    for (const line of lines)
      ledger.set(str(line.account), {
        debit: sumOf(line.debit),
        credit: sumOf(line.credit),
      });
  }
  return { accounts, ledger, output, input133, revenue };
}

export async function computeVatReturn(
  ctx: ReportContext,
  input: VatInput,
): Promise<VatReturnResult> {
  if (!validPeriod(input))
    throw new ReportError(
      'ACCOUNTING_VAT_RETURN_PERIOD',
      'The period is not valid.',
      400,
      'period',
    );
  check(input.manual);
  const { from, to } = periodRange(input);
  const range = { from, to, costCenters: input.costCenters };
  // Everything the return reads is asked at once: the two invoice sides, the ledger checks, and the returns already finalized.
  const ledgerRead = readLedger(ctx, from, to);
  const [sales, purchase, previousList, existing, book] = await Promise.all([
    taxGroups(ctx, { kind: 'sales', ...range }),
    taxGroups(ctx, { kind: 'purchase', ...range }),
    storedOf(ctx, previousPeriod(input)),
    storedOf(ctx, input),
    ledgerRead,
  ]);
  const previous = previousList[0] ?? null;
  const entries = input.manual?.entries ?? {};
  const adjustments = input.manual?.adjustments ?? {};

  const taxed: RateGroup[] = ['rate0', 'rate5', 'rate8', 'rate10', 'other'];
  const sum = (
    figures: GroupFigures,
    names: RateGroup[],
    field: 'taxable' | 'tax',
  ): number => money(names.reduce((s, n) => s + figures.groups[n][field], 0));
  const computed: Record<string, number> = {
    '23': sum(purchase, taxed, 'taxable'),
    '24': sum(purchase, taxed, 'tax'),
    '23a': purchase.imported.taxable,
    '24a': purchase.imported.tax,
    '25': purchase.deductibleTax,
    '26': sales.groups.exempt.taxable,
    '29': sales.groups.rate0.taxable,
    '30': sales.groups.rate5.taxable,
    '31': sales.groups.rate5.tax,
    '32': sum(sales, ['rate10', 'rate8'], 'taxable'),
    '32a': sales.groups.notDeclared.taxable,
    '33': sum(sales, ['rate10', 'rate8'], 'tax'),
    '34a': sales.groups.outOfScope.taxable,
  };
  const value: Record<string, number> = {};
  const indicators: VatIndicator[] = [];
  const add = (
    key: string,
    amount: number,
    source: VatIndicator['source'],
    calc: number | null = null,
  ): void => {
    const adjust = adjustments[key];
    const adjustment =
      source === 'computed' && adjust ? money(adjust.amount) : 0;
    const final = money(amount + adjustment);
    value[key] = final;
    const [label, section] = LABELS[key];
    indicators.push({
      key,
      code: `[${key}]`,
      section,
      label,
      computed: calc,
      adjustment,
      reason: adjustment ? adjust.reason.trim() : null,
      value: final,
      source,
    });
  };
  const noActivity = sales.invoices + purchase.invoices === 0;
  add('21', noActivity ? 1 : 0, 'derived');
  if (previous)
    add(
      '22',
      previous.result.indicators.find((i) => i.key === '43')!.value,
      'previous',
    );
  else add('22', entries['22'] ?? 0, 'manual');
  const calc = (key: string): void =>
    add(key, computed[key], 'computed', computed[key]);
  for (const key of ['23', '24', '23a', '24a', '25']) calc(key);
  for (const key of ['26', '29', '30', '31', '32', '32a', '33']) calc(key);
  add('32b', entries['32b'] ?? 0, 'manual');
  add('34a', computed['34a'], 'computed', computed['34a']);
  add(
    '27',
    value['29'] + value['30'] + value['32'] + value['32a'] - value['32b'],
    'derived',
  );
  add('28', value['31'] + value['33'], 'derived');
  add('34', value['26'] + value['27'] + value['34a'], 'derived');
  add('35', value['28'], 'derived');
  add('36', value['35'] - value['25'], 'derived');
  for (const key of ['37', '38', '39a']) add(key, entries[key] ?? 0, 'manual');
  const net =
    value['36'] - value['22'] + value['37'] - value['38'] - value['39a'];
  add('40a', Math.max(0, net), 'derived');
  add('40b', entries['40b'] ?? 0, 'manual');
  add('40', value['40a'] - value['40b'], 'derived');
  add('41', Math.max(0, -net), 'derived');
  add('42', entries['42'] ?? 0, 'manual');
  add('43', value['41'] - value['42'], 'derived');

  if (value['40b'] > value['40a'])
    throw new ReportError(
      'ACCOUNTING_VAT_RETURN_BAD_ENTRY',
      '[40b] cannot be more than [40a].',
      400,
      'manual.entries.40b',
    );
  if (value['42'] > value['41'])
    throw new ReportError(
      'ACCOUNTING_VAT_RETURN_BAD_ENTRY',
      '[42] cannot be more than [41].',
      400,
      'manual.entries.42',
    );

  const { accounts, ledger, output, input133, revenue } = book;
  const net2 = (ids: string[], side: 'credit' | 'debit'): number =>
    money(
      ids.reduce((s, id) => {
        const l = ledger.get(id);
        if (!l) return s;
        return (
          s + (side === 'credit' ? l.credit - l.debit : l.debit - l.credit)
        );
      }, 0),
    );
  const nameOf = (ids: string[]): string[] =>
    accounts.filter((a) => ids.includes(a.id)).map((a) => a.number ?? a.id);
  const reconcile = (
    key: VatReconciliation['key'],
    report: number,
    ids: string[],
    side: 'credit' | 'debit',
  ): VatReconciliation => {
    const book = net2(ids, side);
    return {
      key,
      report,
      ledger: book,
      difference: money(report - book),
      accounts: nameOf(ids),
      accountIds: ids,
    };
  };
  const reconciliation = [
    reconcile('outputTax', value['35'], output, 'credit'),
    reconcile('inputTax', value['25'], input133, 'debit'),
    reconcile('revenue', value['34'], revenue, 'credit'),
  ];

  const blockers: VatWarning[] = [];
  const warnings: VatWarning[] = [];
  const others = sales.groups.other.invoices + purchase.groups.other.invoices;
  if (others)
    blockers.push({
      code: 'ACCOUNTING_VAT_RETURN_OTHER_RATE',
      metadata: {
        sales: sales.groups.other.invoices,
        purchase: purchase.groups.other.invoices,
      },
    });
  if (!previous && entries['22'] === undefined)
    warnings.push({ code: 'ACCOUNTING_VAT_RETURN_NO_PREVIOUS' });
  if (sales.groups.rate8.invoices)
    warnings.push({ code: 'ACCOUNTING_VAT_RETURN_RATE_8' });
  for (const row of reconciliation)
    if (row.difference !== 0)
      warnings.push({
        code: 'ACCOUNTING_VAT_RETURN_LEDGER_DIFFERENCE',
        metadata: { check: row.key, difference: row.difference },
      });

  const review: VatReturnResult['review']['items'] = [
    {
      key: '27',
      why: 'The formula [27] = [29] + [30] + [32] + [32a] - [32b] of the 2026 form is confirmed by one source only for [32b].',
    },
    ...indicators
      .filter((i) => i.adjustment !== 0)
      .map((i) => ({
        key: i.key,
        why: `Adjusted by ${i.adjustment}: ${i.reason}`,
      })),
    ...indicators
      .filter((i) => i.source === 'manual' && i.value !== 0 && i.key !== '22')
      .map((i) => ({ key: i.key, why: 'Typed by hand.' })),
    ...(previous
      ? []
      : [{ key: '22', why: 'No locked return of the period before.' }]),
  ];

  const same = existing.find((s) => s.amendment === input.amendment) ?? null;
  const baseRow =
    input.amendment > 0
      ? (existing.find((s) => s.amendment === input.amendment - 1) ?? null)
      : null;
  const base = baseRow
    ? {
        id: baseRow.id,
        amendment: baseRow.amendment,
        indicators: Object.fromEntries(
          baseRow.result.indicators.map((i) => [i.key, i.value]),
        ),
        delta43:
          value['43'] -
          (baseRow.result.indicators.find((i) => i.key === '43')?.value ?? 0),
      }
    : null;
  return {
    kind: 'vatReturn',
    periodKind: input.periodKind,
    year: input.year,
    period: input.period,
    amendment: input.amendment,
    from,
    to,
    indicators,
    sales,
    purchase,
    reconciliation,
    blockers,
    warnings,
    review: {
      note: 'Số liệu cần kế toán trưởng soát trước khi nộp',
      items: review,
    },
    finalized: same
      ? { id: same.id, at: same.createdAt, by: same.createdBy }
      : null,
    base,
  };
}

/** Writes the locked return. The caller has checked `finalizeTaxReturn`. */
export async function finalizeVatReturn(
  ctx: ReportContext,
  input: VatInput,
  userId: string | null,
): Promise<{ id: string; hash: string; result: VatReturnResult }> {
  if (input.costCenters?.length)
    throw new ReportError(
      'ACCOUNTING_VAT_RETURN_COST_CENTER',
      'A return is finalized for the whole company: leave the cost centres empty.',
      400,
      'costCenters',
    );
  const result = await computeVatReturn(ctx, input);
  if (result.finalized)
    throw new ReportError(
      'ACCOUNTING_VAT_RETURN_ALREADY_FINALIZED',
      'This return is finalized already.',
      400,
    );
  if (result.blockers.length)
    throw new ReportError(
      'ACCOUNTING_VAT_RETURN_BLOCKED',
      'Invoices at a rate the return cannot declare (not 0, 5, 8 or 10 %). Fix the tax templates first.',
      400,
      undefined,
      { blockers: result.blockers.map((b) => b.code) },
    );
  if (input.amendment > 0 && !result.base)
    throw new ReportError(
      'ACCOUNTING_VAT_RETURN_NO_BASE',
      'An amendment needs the return before it to be finalized.',
      400,
      'amendment',
    );
  const hash = hashOfResult(result);
  const id = randomUUID();
  await ctx.knex('accounting_report_runs').insert({
    id,
    report: VAT_REPORT,
    template: `${keyOf(input)}:${input.amendment}`,
    parameters: JSON.stringify({
      filters: { from: result.from, to: result.to },
      template: undefined,
    }),
    status: 'done',
    progress: 100,
    result_file: gzipSync(Buffer.from(JSON.stringify(result), 'utf8')).toString(
      'base64',
    ),
    result_hash: hash,
    row_count: result.indicators.length,
    locked: true,
    manual: JSON.stringify(input.manual ?? {}),
    created_by_id: userId,
    created_at: new Date().toISOString(),
    finished_at: new Date().toISOString(),
  });
  return { id, hash, result };
}

/** A finalized return as it was filed; `verified` is false when the stored hash no longer matches. */
export async function readVatReturn(
  ctx: ReportContext,
  id: string,
): Promise<{ result: VatReturnResult; verified: boolean; manual: unknown }> {
  const row = (
    await rowsOf(
      ctx
        .knex('accounting_report_runs')
        .where('id', id)
        .where('report', VAT_REPORT)
        .limit(1),
    )
  )[0];
  if (!row)
    throw new ReportError(
      'ACCOUNTING_REPORT_RUN_NOT_FOUND',
      'The return was not found.',
      404,
    );
  const result = unpack(row.result_file);
  return {
    result,
    verified: hashOfResult(result) === str(row.result_hash),
    manual: row.manual
      ? typeof row.manual === 'string'
        ? JSON.parse(row.manual)
        : row.manual
      : null,
  };
}
