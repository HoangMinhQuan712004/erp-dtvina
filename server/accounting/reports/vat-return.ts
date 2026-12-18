import {
  ReportError,
  costCentersWithChildren,
  money,
  rowsOf,
  type Row,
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
 * R8, the VAT return 01/GTGT (docs/design/accounting-fields/gd2-bao-cao.md, section 7; B16 part 2). ERPNext has no such return (it is
 * the Vietnamese form, group A of the audit); the figures come from the approved invoices, split by VAT group as the invoice list by VAT
 * rate (`taxStatement`) splits them, in ONE `GROUP BY` statement for each side ({@link taxGroups}) so the cost does not grow with the
 * invoices a month holds.
 *
 * Nothing is stored (ERPNext keeps no filed report either; its reports are read and exported as the books stand): a figure is
 * "calculated" (from the invoices), "manual" (typed: no source), "previous" ([22], the [43] of the period before, worked out again from
 * the books, see {@link carriedForward}) or "derived" (a formula of the others).
 */
export type PeriodKind = 'month' | 'quarter';

export interface VatPeriod {
  readonly periodKind: PeriodKind;
  readonly year: number;
  /** 1 to 12 for a month, 1 to 4 for a quarter. */
  readonly period: number;
}

export interface VatManual {
  /** Indicators with no source ([32b], [37], [38], [39a], [40b], [42]) and [22] when it is typed instead of carried. */
  readonly entries?: Readonly<Record<string, number>> | undefined;
}

export interface VatInput extends VatPeriod {
  readonly manual?: VatManual | undefined;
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
 * purchase side also reads the deductible tax (`vat_deductible` of the tax row).
 *
 * Imported goods (docs/design/nhap-khau.md, 5) are not counted from their invoice lines: an approved invoice belongs to the period
 * its import VAT was PAID in (`import_vat_paid_date`; none, no period), its value is the VAT base of the customs declaration and
 * its tax the import VAT of each row, grouped by the row's own rate (none: not subject). A return of imported goods changes
 * nothing here. The two halves are one statement (`UNION ALL`).
 *
 * A return to a supplier with goods (docs/design/mua-hang-fields/dot-4-tra-hang-va-chi-phi.md, 8.1) counts by who issues its
 * invoice: the supplier's adjustment comes off the purchases of the period it was received in; an invoice the company
 * issues itself is a sale of the period it is made.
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
  // The period of a purchase invoice, the same in the scope and in the main statement.
  const periodSql = purchase
    ? "(h.purchase_kind <> 'buyingList' AND ((h.return_booking IS NULL AND h.posting_date >= ? AND h.posting_date <= ?) OR (h.return_booking IS NOT NULL AND h.adjustment_by = 'supplier' AND h.adjustment_received_date >= ? AND h.adjustment_received_date <= ?)))"
    : 'h.posting_date >= ? AND h.posting_date <= ?';
  const periodBindings = purchase
    ? [filters.from, filters.to, filters.from, filters.to]
    : [filters.from, filters.to];
  const scope = knex(`${t.header} as h`)
    .select('h.id')
    .where('h.status', 'approved')
    .where('h.is_opening', false)
    .whereRaw(periodSql, periodBindings);
  if (purchase) scope.where('h.is_import', false);
  if (costIds) scope.whereIn('h.cost_center', costIds);
  const scopeSql = scope.toSQL();
  // The same conditions on the header written out, so the main statement reads the headers once, not through `IN`.
  const costSql = costIds
    ? ` AND h.cost_center IN (${costIds.map(() => '?').join(', ')})`
    : '';
  const filterSql = `h.status = ? AND h.is_opening = ? AND ${periodSql}${
    purchase ? ' AND h.is_import = ?' : ''
  }${costSql}`;
  const filterBindings = [
    'approved',
    false,
    ...periodBindings,
    ...(purchase ? [false] : []),
    ...(costIds ?? []),
  ];
  const unwrap = (r: unknown): unknown =>
    Array.isArray(r) ? r : ((r as { rows: unknown[] }).rows ?? r);
  const run = (sql: string, bindings: unknown[]) =>
    rowsOf(knex.raw(sql, bindings as never[]).then(unwrap));
  const kind = (rate: string): string =>
    `CASE WHEN v.vat_kind = 'exempt' THEN 'exempt' WHEN v.vat_kind = 'notDeclared' THEN 'notDeclared' WHEN v.vat_kind = 'outOfScope' THEN 'outOfScope' WHEN ROUND(COALESCE(${rate}, 0), 4) = 0 THEN 'rate0' WHEN ROUND(${rate}, 4) = 5 THEN 'rate5' WHEN ROUND(${rate}, 4) = 8 THEN 'rate8' WHEN ROUND(${rate}, 4) = 10 THEN 'rate10' ELSE 'other' END`;
  const imp = purchase
    ? ', 0 AS imp_taxable, 0 AS imp_tax, 0 AS imp_blocked'
    : '';
  const importRate = 'i.import_vat_rate';
  const importKind = `CASE WHEN ${importRate} IS NULL THEN 'exempt' WHEN ROUND(${importRate}, 4) = 0 THEN 'rate0' WHEN ROUND(${importRate}, 4) = 5 THEN 'rate5' WHEN ROUND(${importRate}, 4) = 8 THEN 'rate8' WHEN ROUND(${importRate}, 4) = 10 THEN 'rate10' ELSE 'other' END`;
  const importBase =
    'COALESCE(SUM(COALESCE(i.customs_value, 0) + COALESCE(i.import_duty_amount, 0) + COALESCE(i.excise_amount, 0) + COALESCE(i.environment_tax_amount, 0)), 0)';
  const importTax = 'COALESCE(SUM(i.import_vat_amount), 0)';
  // `lines` is 0 so the guard below counts the domestic lines only.
  const imported = purchase
    ? ` UNION ALL SELECT ${importKind} AS grp, 0 AS lines, COUNT(DISTINCT h.id) AS invoices, ${importBase} AS taxable, ${importTax} AS tax, ${importBase} AS imp_taxable, ${importTax} AS imp_tax, COALESCE(SUM(CASE WHEN i.import_vat_deductible = ? THEN i.import_vat_amount ELSE 0 END), 0) AS imp_blocked FROM ${t.header} h JOIN ${t.items} i ON i.document_id = h.id WHERE h.status = ? AND h.is_opening = ? AND h.is_import = ? AND h.is_return = ? AND h.import_vat_paid_date >= ? AND h.import_vat_paid_date <= ?${costSql} GROUP BY ${importKind}`
    : '';
  const importedBindings = purchase
    ? [
        false,
        'approved',
        false,
        true,
        false,
        filters.from,
        filters.to,
        ...(costIds ?? []),
      ]
    : [];
  // The returns the company invoices itself are sales: positive figures from the purchase side's rows.
  const soldBack = purchase
    ? ''
    : ` UNION ALL SELECT ${kind('d.rate')} AS grp, 0 AS lines, COUNT(DISTINCT h.id) AS invoices, COALESCE(SUM(-i.base_net_amount), 0) AS taxable, COALESCE(SUM(-d.amount), 0) AS tax FROM purchase_invoices h JOIN purchase_invoice_items i ON i.document_id = h.id LEFT JOIN item_tax_templates v ON v.id = i.item_tax_template LEFT JOIN (SELECT k.document_id AS document_id, CAST(k.item_row AS INTEGER) AS item_no, SUM(k.rate) AS rate, SUM(k.amount) AS amount FROM purchase_invoice_item_wise_tax_details k JOIN purchase_invoices r ON r.id = k.document_id WHERE r.return_booking IS NOT NULL AND r.adjustment_by = ? AND r.posting_date >= ? AND r.posting_date <= ? GROUP BY k.document_id, CAST(k.item_row AS INTEGER)) d ON d.document_id = i.document_id AND d.item_no = i.sort + 1 WHERE h.return_booking IS NOT NULL AND h.adjustment_by = ? AND h.status = ? AND h.posting_date >= ? AND h.posting_date <= ?${costSql} GROUP BY ${kind('d.rate')}`;
  const soldBackBindings = purchase
    ? []
    : [
        'buyer',
        filters.from,
        filters.to,
        'buyer',
        'approved',
        filters.from,
        filters.to,
        ...(costIds ?? []),
      ];
  // The fast statement joins each line to its detail row (an invoice line has one: the VAT row) and groups by invoice and group, then by
  // group. A line with two detail rows (two tax rows) would be counted twice, so the guard below looks for one first and, if there is,
  // the exact statement adds the rates of the rows of a line before it takes the group (as `taxStatement` does), at the price of one more
  // pass over the detail lines.
  const fast = `SELECT ${kind('k.rate')} AS grp, COUNT(*) AS lines, COUNT(DISTINCT h.id) AS invoices, COALESCE(SUM(i.base_net_amount), 0) AS taxable, COALESCE(SUM(k.amount), 0) AS tax${imp} FROM ${t.header} h JOIN ${t.items} i ON i.document_id = h.id LEFT JOIN item_tax_templates v ON v.id = i.item_tax_template LEFT JOIN ${t.details} k ON k.document_id = i.document_id AND k.item_row = CAST(i.sort + 1 AS VARCHAR(64)) WHERE ${filterSql} GROUP BY ${kind('k.rate')}${imported}${soldBack}`;
  const fastBindings = [
    ...filterBindings,
    ...importedBindings,
    ...soldBackBindings,
  ];
  // The number of lines the invoices have: the fast statement counts a line twice when it has two detail rows, so a different count
  // sends the statement to the exact way (one cheap pass, instead of grouping the detail rows to look for a repeat).
  const guard = `SELECT COUNT(*) AS n FROM ${t.items} i JOIN ${t.header} h ON h.id = i.document_id WHERE ${filterSql}`;
  // The tax of the lines that may not be deducted ([24] minus [25]): the rows of `purchase_invoice_taxes` with `vat_deductible` off.
  const notDeducted = purchase
    ? `SELECT COALESCE(SUM(k.amount), 0) AS n FROM ${t.details} k JOIN purchase_invoice_taxes x ON x.document_id = k.document_id AND x.sort + 1 = CAST(k.tax_row AS INTEGER) AND x.vat_deductible = ? JOIN ${t.header} h ON h.id = k.document_id WHERE ${filterSql}`
    : null;
  // The three statements read different tables and need nothing from each other, so they run together (the deductible-tax
  // statement used to wait for the other two: its 65 ms on 20.000 lines were added to the time of the return).
  const [fastRows, guarded, notDeductedRows] = await Promise.all([
    run(fast, fastBindings),
    run(guard, filterBindings),
    notDeducted
      ? run(notDeducted, [false, ...filterBindings])
      : Promise.resolve([] as Row[]),
  ]);
  let rows = fastRows;
  const joined = fastRows.reduce((sum, row) => sum + Number(row.lines), 0);
  if (joined !== Number(guarded[0]?.n ?? 0)) {
    const detailSql = `SELECT k.document_id AS document_id, CAST(k.item_row AS INTEGER) AS item_no, SUM(k.rate) AS rate, SUM(k.amount) AS amount FROM ${t.details} k WHERE k.document_id IN (${scopeSql.sql}) GROUP BY k.document_id, CAST(k.item_row AS INTEGER)`;
    const exact = `SELECT ${kind('d.rate')} AS grp, COUNT(*) AS lines, COUNT(DISTINCT h.id) AS invoices, COALESCE(SUM(i.base_net_amount), 0) AS taxable, COALESCE(SUM(d.amount), 0) AS tax${imp.replaceAll('k.amount', 'd.amount')} FROM ${t.header} h JOIN ${t.items} i ON i.document_id = h.id LEFT JOIN item_tax_templates v ON v.id = i.item_tax_template LEFT JOIN (${detailSql}) d ON d.document_id = i.document_id AND d.item_no = i.sort + 1 WHERE ${filterSql} GROUP BY ${kind('d.rate')}${imported}${soldBack}`;
    rows = await run(exact, [
      ...scopeSql.bindings,
      ...filterBindings,
      ...importedBindings,
      ...soldBackBindings,
    ]);
  }
  const groups = Object.fromEntries(
    RATE_GROUPS.map((name) => [name, emptyFigure()]),
  ) as Record<RateGroup, GroupFigure>;
  let impTaxable = 0;
  let impTax = 0;
  let impBlocked = 0;
  let invoices = 0;
  for (const row of rows) {
    const name = str(row.grp) as RateGroup;
    const so = groups[name];
    groups[name] = {
      invoices: so.invoices + Number(row.invoices),
      taxable: so.taxable + sumOf(row.taxable),
      tax: so.tax + sumOf(row.tax),
    };
    // [23a] is the imported part of [23], so what is not subject to VAT is in neither.
    if (name !== 'exempt') {
      impTaxable += sumOf(row.imp_taxable);
      impTax += sumOf(row.imp_tax);
    }
    impBlocked += sumOf(row.imp_blocked);
    invoices += Number(row.invoices);
  }
  const totalTax = Object.values(groups).reduce((sum, g) => sum + g.tax, 0);
  // Tax lost by paying in cash (docs/design/mua-hang.md 3.7) comes off the period it was paid in.
  const lost = purchase
    ? await run(
        `SELECT COALESCE(SUM(c.lost_vat), 0) AS n FROM purchase_cash_losses c JOIN purchase_invoices h ON h.id = c.purchase_invoice WHERE c.status = ? AND h.status = ? AND c.posting_date >= ? AND c.posting_date <= ?${costSql}`,
        ['posted', 'approved', filters.from, filters.to, ...(costIds ?? [])],
      )
    : [];
  // What a return gives back of that lost tax, in the period the return counts.
  const lostBack = purchase
    ? await run(
        `SELECT COALESCE(SUM(h.return_lost_vat), 0) AS n FROM purchase_invoices h WHERE ${filterSql}`,
        filterBindings,
      )
    : [];
  const deductibleTax = purchase
    ? totalTax -
      sumOf(notDeductedRows[0]?.n) -
      impBlocked -
      sumOf(lost[0]?.n) +
      sumOf(lostBack[0]?.n)
    : 0;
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
  readonly value: number;
  readonly source: 'computed' | 'manual' | 'previous' | 'derived';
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
  readonly from: string;
  readonly to: string;
  readonly indicators: readonly VatIndicator[];
  readonly sales: GroupFigures;
  readonly purchase: GroupFigures;
  readonly warnings: readonly VatWarning[];
}

/**
 * The approved invoices of imported goods up to the end of the period whose import VAT is not paid yet: they are in no period,
 * so the return says how many there are. An invoice with no import VAT has nothing to pay.
 */
async function unpaidImports(
  ctx: ReportContext,
  to: string,
  costCenters: readonly string[] | undefined,
): Promise<number> {
  const { knex } = ctx;
  const costIds = costCenters?.length
    ? await costCentersWithChildren(ctx, costCenters)
    : null;
  const query = knex('purchase_invoices as h')
    .count({ n: '*' })
    .where('h.is_import', true)
    .where('h.status', 'approved')
    .where('h.is_opening', false)
    .where('h.is_return', false)
    .whereNull('h.import_vat_paid_date')
    .where('h.posting_date', '<=', to)
    .whereExists(
      knex('purchase_invoice_items as i')
        .select(knex.raw('1'))
        .whereRaw('i.document_id = h.id')
        .where('i.import_vat_amount', '>', 0),
    );
  if (costIds) query.whereIn('h.cost_center', costIds);
  const rows = await rowsOf(query);
  return Number(rows[0]?.n ?? 0);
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

export const validPeriod = (period: VatPeriod): boolean =>
  Number.isInteger(period.period) &&
  period.period >= 1 &&
  period.period <= (period.periodKind === 'month' ? 12 : 4);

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
}

/** How many periods before the one asked the carried [22] is worked back from (a deductible balance older than that is typed in [22]). */
const CARRY_LOOKBACK = { month: 12, quarter: 4 } as const;

/**
 * [22] without a typed figure: the [43] of the period before, worked out again from the books instead of read from a stored return.
 * The chain starts {@link CARRY_LOOKBACK} periods back with nothing carried and, for each period, takes what the invoices give for
 * [25] and [35] (the entries of [37], [38], [39a], [40b] and [42] of an earlier period are not kept, so they count as zero there).
 * [43] of a period is what stays deductible after it: `max(0, [25] + [22] - [35])`.
 */
async function carriedForward(
  ctx: ReportContext,
  period: VatPeriod,
  costCenters: readonly string[] | undefined,
): Promise<number> {
  const chain: VatPeriod[] = [];
  let at = period;
  for (let n = 0; n < CARRY_LOOKBACK[period.periodKind]; n += 1) {
    at = previousPeriod(at);
    chain.unshift(at);
  }
  const figures = await Promise.all(
    chain.map(async (item) => {
      const { from, to } = periodRange(item);
      const range = { from, to, costCenters };
      const [sales, purchase] = await Promise.all([
        taxGroups(ctx, { kind: 'sales', ...range }),
        taxGroups(ctx, { kind: 'purchase', ...range }),
      ]);
      const output =
        sales.groups.rate5.tax +
        sales.groups.rate10.tax +
        sales.groups.rate8.tax;
      return output - purchase.deductibleTax;
    }),
  );
  let carry = 0;
  for (const net of figures) carry = Math.max(0, money(carry - net));
  return money(carry);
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
  const entries = input.manual?.entries ?? {};
  // Everything the return reads is asked at once: the two invoice sides, the carried balance and the unpaid imports.
  const [sales, purchase, carried, unpaid] = await Promise.all([
    taxGroups(ctx, { kind: 'sales', ...range }),
    taxGroups(ctx, { kind: 'purchase', ...range }),
    entries['22'] === undefined
      ? carriedForward(ctx, input, input.costCenters)
      : Promise.resolve(0),
    unpaidImports(ctx, to, input.costCenters),
  ]);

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
  ): void => {
    const final = money(amount);
    value[key] = final;
    const [label, section] = LABELS[key];
    indicators.push({
      key,
      code: `[${key}]`,
      section,
      label,
      value: final,
      source,
    });
  };
  const noActivity = sales.invoices + purchase.invoices === 0;
  add('21', noActivity ? 1 : 0, 'derived');
  if (entries['22'] === undefined) add('22', carried, 'previous');
  else add('22', entries['22'], 'manual');
  const calc = (key: string): void => add(key, computed[key], 'computed');
  for (const key of ['23', '24', '23a', '24a', '25']) calc(key);
  for (const key of ['26', '29', '30', '31', '32', '32a', '33']) calc(key);
  add('32b', entries['32b'] ?? 0, 'manual');
  add('34a', computed['34a'], 'computed');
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

  const warnings: VatWarning[] = [];
  if (sales.groups.rate8.invoices)
    warnings.push({ code: 'ACCOUNTING_VAT_RETURN_RATE_8' });
  if (unpaid)
    warnings.push({
      code: 'ACCOUNTING_VAT_RETURN_IMPORT_UNPAID',
      metadata: { count: unpaid, to },
    });
  return {
    kind: 'vatReturn',
    periodKind: input.periodKind,
    year: input.year,
    period: input.period,
    from,
    to,
    indicators,
    sales,
    purchase,
    warnings,
  };
}
