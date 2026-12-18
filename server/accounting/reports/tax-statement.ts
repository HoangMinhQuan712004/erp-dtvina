import { applyDimensionFilters } from './dimension-filter.js';
import { numberOf } from '../posting-math.js';
import {
  ReportError,
  costCentersWithChildren,
  dateOf,
  money,
  sumOf,
  text,
  type ReportContext,
  str,
  rowsOf,
  pageByGroups,
} from './shared.js';

/**
 * The invoice list by VAT rate (docs/design/accounting-ui.md, 8.5): the approved sales or purchase invoices of a period, split by
 * the rate each line was taxed at, so a return shows as a negative amount and an invoice with two rates appears under both. ERPNext
 * has the same figures in its sales and purchase registers; the grouping by rate and the two "not taxed" groups are the Vietnamese
 * part (accounting.md, section 12): a line whose item tax template is "không chịu thuế" or "không kê khai, tính nộp" is told from
 * a 0 % line by the template's `vatKind`.
 *
 * Imported goods (docs/design/nhap-khau.md, 5) are listed in the period their import VAT was paid: the document number and
 * date are the payment slip's, the note is the customs declaration, the value is the VAT base of the declaration and the group
 * the rate of each row. A return of imported goods is not listed.
 *
 * Reads: one statement for the invoices of the period (two for purchases: bought at home, imported), then for each 500 of
 * them one for the lines and one for the tax detail of the lines, so the cost grows with the invoices, not with the ledger.
 */
export type StatementKind = 'sales' | 'purchase';
export type RateGroup =
  | 'exempt'
  | 'notDeclared'
  | 'outOfScope'
  | 'rate0'
  | 'rate5'
  | 'rate8'
  | 'rate10'
  | 'other';

export const RATE_GROUPS: readonly RateGroup[] = [
  'exempt',
  'notDeclared',
  'outOfScope',
  'rate0',
  'rate5',
  'rate8',
  'rate10',
  'other',
];

export interface TaxStatementFilters {
  readonly kind: StatementKind;
  readonly from: string;
  readonly to: string;
  readonly parties?: readonly string[] | undefined;
  readonly costCenters?: readonly string[] | undefined;
  readonly projects?: readonly string[] | undefined;
  /** The dimension filters, by `fieldname` of the dimension. */
  readonly dimensions?:
    Readonly<Record<string, readonly string[] | undefined>> | undefined;
  /** Only these rate groups are listed and counted (the 01/GTGT opens the groups of an indicator); absent or empty: all. */
  readonly groups?: readonly RateGroup[] | undefined;
  /**
   * Purchase only: list and count only the lines whose tax may be deducted (`vat_deductible` of the tax row), and only that
   * tax: the invoices behind [25] of the 01/GTGT. A line with no deductible tax is left out; ignored for sales.
   */
  readonly deductibleOnly?: boolean | undefined;
}

export interface TaxStatementRow {
  readonly group: RateGroup;
  /** The number of the row inside its group, from 1. */
  readonly seq: number;
  readonly invoiceType: 'salesInvoice' | 'purchaseInvoice';
  readonly invoiceId: string;
  readonly invoiceNumber: string | null;
  readonly invoiceDate: string;
  readonly party: string | null;
  readonly partyName: string | null;
  readonly taxId: string | null;
  /** The supplier's own number and date, on a purchase invoice. */
  readonly billNo: string | null;
  readonly billDate: string | null;
  readonly isReturn: boolean;
  /** The rate of the group, as a percentage (null for the two not taxed groups and for "other"). */
  readonly rate: number | null;
  readonly taxable: number;
  readonly tax: number;
  readonly note: string | null;
}

export interface TaxStatementGroup {
  readonly group: RateGroup;
  readonly invoices: number;
  readonly taxable: number;
  readonly tax: number;
}

export interface TaxStatement {
  readonly kind: StatementKind;
  readonly from: string;
  readonly to: string;
  readonly groups: readonly TaxStatementGroup[];
  readonly total: { taxable: number; tax: number; invoices: number };
  /** The rows of the page: whole rate groups, a group larger than `limit * 1.5` cut into pages. */
  readonly rows: readonly TaxStatementRow[];
  /** How many rows the report has. */
  readonly count: number;
  readonly page: number;
  readonly pageCount: number;
  /** The groups that stand on the page; their figures are those of the whole group. */
  readonly pageGroups: readonly {
    readonly group: RateGroup;
    /** The page opens with the middle of this group: its head is drawn again with "(tiếp)". */
    readonly continued: boolean;
    /** The page holds the group's last row. */
    readonly complete: boolean;
  }[];
}

const TABLES = {
  sales: {
    type: 'salesInvoice' as const,
    header: 'sales_invoices',
    items: 'sales_invoice_items',
    details: 'sales_invoice_item_wise_tax_details',
    party: 'customer',
    name: 'customer_name',
  },
  purchase: {
    type: 'purchaseInvoice' as const,
    header: 'purchase_invoices',
    items: 'purchase_invoice_items',
    details: 'purchase_invoice_item_wise_tax_details',
    party: 'supplier',
    name: 'supplier_name',
  },
};

const groupOf = (rate: number): { group: RateGroup; rate: number | null } => {
  const rounded = Math.round(rate * 10000) / 10000;
  if (rounded === 0) return { group: 'rate0', rate: 0 };
  if (rounded === 5) return { group: 'rate5', rate: 5 };
  if (rounded === 8) return { group: 'rate8', rate: 8 };
  if (rounded === 10) return { group: 'rate10', rate: 10 };
  return { group: 'other', rate: null };
};

export async function taxStatement(
  ctx: ReportContext,
  filters: TaxStatementFilters,
  page: { page?: number; limit?: number; unlimited?: boolean } = {},
): Promise<TaxStatement> {
  if (filters.from > filters.to)
    throw new ReportError(
      'ACCOUNTING_REPORT_DATE_ORDER',
      'The start date is after the end date.',
      400,
      'from',
    );
  const tables = TABLES[filters.kind];
  const { knex } = ctx;
  const costIds = filters.costCenters?.length
    ? await costCentersWithChildren(ctx, filters.costCenters)
    : null;
  const purchase = filters.kind === 'purchase';
  const headersOf = (imports: boolean) => {
    const dated = imports ? 'import_vat_paid_date' : 'posting_date';
    const query = knex(tables.header)
      .select(
        'id',
        'number',
        tables.party,
        tables.name,
        'tax_id',
        'is_return',
        'status',
        'remarks',
        knex.raw(`${dateOf(ctx, dated)} as posting_date`),
        ...(purchase
          ? ['bill_no', knex.raw(`${dateOf(ctx, 'bill_date')} as bill_date`)]
          : []),
        ...(imports
          ? ['is_import', 'import_tax_receipt_no', 'customs_declaration_no']
          : []),
      )
      .where('status', 'approved')
      .where('is_opening', false)
      .orderBy(dated)
      .orderBy('number')
      .orderBy('id');
    // A return with goods the supplier adjusts counts when the adjustment invoice comes; one the company invoices
    // itself is in the sales list (below), not here.
    if (purchase && !imports)
      query.whereRaw(
        "((return_booking IS NULL AND posting_date >= ? AND posting_date <= ?) OR (return_booking IS NOT NULL AND adjustment_by = 'supplier' AND adjustment_received_date >= ? AND adjustment_received_date <= ?))",
        [filters.from, filters.to, filters.from, filters.to],
      );
    else query.where(dated, '>=', filters.from).where(dated, '<=', filters.to);
    // A bảng kê thu mua has no deductible tax and is in no return or list of the VAT (dot-4 3.2).
    if (purchase) query.where('is_import', imports).whereNot('purchase_kind', 'buyingList');
    if (imports) query.where('is_return', false);
    if (filters.parties?.length)
      query.whereIn(tables.party, [...filters.parties]);
    if (costIds) query.whereIn('cost_center', costIds);
    applyDimensionFilters(query, filters);
    return query;
  };
  const [domestic, imported] = await Promise.all([
    rowsOf(headersOf(false)),
    purchase ? rowsOf(headersOf(true)) : Promise.resolve([]),
  ]);
  const soldBack = purchase
    ? []
    : await rowsOf(
        (() => {
          const back = TABLES.purchase;
          const query = knex(back.header)
            .select(
              'id',
              'number',
              back.party,
              back.name,
              'tax_id',
              'remarks',
              'bill_no',
              knex.raw(`${dateOf(ctx, 'bill_date')} as bill_date`),
              knex.raw(`${dateOf(ctx, 'posting_date')} as posting_date`),
            )
            .where('status', 'approved')
            .whereNotNull('return_booking')
            .where('adjustment_by', 'buyer')
            .where('posting_date', '>=', filters.from)
            .where('posting_date', '<=', filters.to);
          // A customer filter names no supplier.
          if (filters.parties?.length) query.whereRaw('1 = 0');
          if (costIds) query.whereIn('cost_center', costIds);
          applyDimensionFilters(query, filters);
          return query;
        })(),
      );
  const invoices = imported.length
    ? [...domestic, ...imported].sort(
        (a, b) =>
          str(a.posting_date).localeCompare(str(b.posting_date)) ||
          str(a.number).localeCompare(str(b.number)),
      )
    : domestic;
  const kinds = new Map<string, string>(
    (await rowsOf(knex('item_tax_templates').select('id', 'vat_kind'))).map(
      (row) => [str(row.id), str(row.vat_kind ?? 'byRate')],
    ),
  );
  const byGroup = new Map<RateGroup, TaxStatementRow[]>(
    RATE_GROUPS.map((group) => [group, []]),
  );
  const sources = [
    { tables, invoices, sign: 1 },
    { tables: TABLES.purchase, invoices: soldBack, sign: -1 },
  ];
  const chunks = sources.flatMap((source) =>
    Array.from(
      { length: Math.ceil(source.invoices.length / 500) },
      (_, at) => ({
        ...source,
        chunk: source.invoices.slice(at * 500, (at + 1) * 500),
      }),
    ),
  );
  for (const { tables, chunk, sign } of chunks) {
    const ids = chunk.map((invoice) => str(invoice.id));
    const items = await rowsOf(
      knex(tables.items)
        .select(
          'id',
          'document_id',
          'sort',
          'base_net_amount',
          'item_tax_template',
          ...(purchase
            ? [
                'customs_value',
                'import_duty_amount',
                'excise_amount',
                'environment_tax_amount',
                'import_vat_rate',
                'import_vat_amount',
                'import_vat_deductible',
              ]
            : []),
        )
        .whereIn('document_id', ids),
    );
    const details = await rowsOf(
      knex(tables.details)
        .select('document_id', 'item_row')
        .sum({ rate: 'rate', amount: 'amount' })
        .whereIn('document_id', ids)
        .groupBy('document_id', 'item_row'),
    );
    // The tax of each line that may be deducted: the detail rows whose tax row of the invoice has `vat_deductible` on.
    const deductibleOf =
      filters.deductibleOnly && filters.kind === 'purchase'
        ? new Map(
            (
              await rowsOf(
                knex(`${tables.details} as k`)
                  .join('purchase_invoice_taxes as x', function () {
                    this.on('x.document_id', 'k.document_id').andOn(
                      knex.raw('x.sort + 1 = CAST(k.tax_row AS INTEGER)'),
                    );
                  })
                  .where('x.vat_deductible', true)
                  .whereIn('k.document_id', ids)
                  .select('k.document_id', 'k.item_row')
                  .sum({ amount: 'k.amount' })
                  .groupBy('k.document_id', 'k.item_row'),
              )
            ).map((row) => [
              `${str(row.document_id)}:${str(row.item_row)}`,
              sumOf(row.amount),
            ]),
          )
        : null;
    const detailOf = new Map(
      details.map((row) => [
        `${str(row.document_id)}:${str(row.item_row)}`,
        { rate: numberOf(row.rate), amount: sumOf(row.amount) },
      ]),
    );
    const linesOf = new Map<string, Record<string, unknown>[]>();
    for (const item of items) {
      const list = linesOf.get(str(item.document_id));
      if (list) list.push(item);
      else linesOf.set(str(item.document_id), [item]);
    }
    for (const invoice of chunk) {
      const split = new Map<
        RateGroup,
        { taxable: number; tax: number; rate: number | null }
      >();
      const isImport = Boolean(invoice.is_import) && invoice.is_import !== '0';
      for (const item of linesOf.get(str(invoice.id)) ?? []) {
        if (isImport) {
          const deductible =
            Boolean(item.import_vat_deductible) &&
            item.import_vat_deductible !== '0';
          const vat = sumOf(item.import_vat_amount);
          if (filters.deductibleOnly && (!deductible || !vat)) continue;
          const { group, rate } =
            item.import_vat_rate === null || item.import_vat_rate === undefined
              ? { group: 'exempt' as RateGroup, rate: null }
              : groupOf(numberOf(item.import_vat_rate));
          const part = split.get(group) ?? { taxable: 0, tax: 0, rate };
          part.taxable +=
            sumOf(item.customs_value) +
            sumOf(item.import_duty_amount) +
            sumOf(item.excise_amount) +
            sumOf(item.environment_tax_amount);
          part.tax += vat;
          split.set(group, part);
          continue;
        }
        // The detail names the item by its number in the invoice: `item_row` "1" is the line with `sort` 0 (found in B16 part 2: the
        // list read it as the line's id, so a taxed line showed as 0 %).
        const detail = detailOf.get(
          `${str(item.document_id)}:${Number(item.sort ?? 0) + 1}`,
        );
        const deducted = deductibleOf?.get(
          `${str(item.document_id)}:${Number(item.sort ?? 0) + 1}`,
        );
        if (deductibleOf && !deducted) continue;
        const kind = item.item_tax_template
          ? kinds.get(str(item.item_tax_template))
          : undefined;
        const { group, rate } =
          kind === 'exempt'
            ? { group: 'exempt' as RateGroup, rate: null }
            : kind === 'notDeclared'
              ? { group: 'notDeclared' as RateGroup, rate: null }
              : kind === 'outOfScope'
                ? { group: 'outOfScope' as RateGroup, rate: null }
                : groupOf(detail?.rate ?? 0);
        const part = split.get(group) ?? { taxable: 0, tax: 0, rate };
        part.taxable += sign * sumOf(item.base_net_amount);
        part.tax +=
          sign * (deductibleOf ? (deducted ?? 0) : (detail?.amount ?? 0));
        split.set(group, part);
      }
      for (const [group, part] of split) {
        const list = byGroup.get(group)!;
        list.push({
          group,
          seq: list.length + 1,
          invoiceType: tables.type,
          invoiceId: str(invoice.id),
          invoiceNumber: text(invoice.number),
          invoiceDate: str(invoice.posting_date),
          party: text(invoice[tables.party]),
          partyName: text(invoice[tables.name]),
          taxId: text(invoice.tax_id),
          billNo: isImport
            ? text(invoice.import_tax_receipt_no)
            : text(invoice.bill_no),
          billDate: isImport
            ? str(invoice.posting_date)
            : text(invoice.bill_date),
          isReturn: Boolean(invoice.is_return) && invoice.is_return !== '0',
          rate: part.rate,
          taxable: money(part.taxable),
          tax: money(part.tax),
          note: isImport
            ? text(invoice.customs_declaration_no)
            : (text(invoice.remarks)?.slice(0, 200) ?? null),
        });
      }
    }
  }
  if (soldBack.length)
    for (const list of byGroup.values()) {
      list.sort(
        (a, b) =>
          a.invoiceDate.localeCompare(b.invoiceDate) ||
          str(a.invoiceNumber).localeCompare(str(b.invoiceNumber)),
      );
      list.forEach((row, at) => {
        list[at] = { ...row, seq: at + 1 };
      });
    }
  if (filters.groups?.length)
    for (const group of RATE_GROUPS)
      if (!filters.groups.includes(group)) byGroup.set(group, []);
  const groups: TaxStatementGroup[] = RATE_GROUPS.map((group) => {
    const rows = byGroup.get(group)!;
    return {
      group,
      invoices: rows.length,
      taxable: money(rows.reduce((sum, row) => sum + row.taxable, 0)),
      tax: money(rows.reduce((sum, row) => sum + row.tax, 0)),
    };
  });
  const flat = RATE_GROUPS.flatMap((group) => byGroup.get(group)!);
  const limit = page.unlimited
    ? Math.max(flat.length, 1)
    : Math.min(Math.max(Math.trunc(page.limit ?? 100), 1), 1000);
  const cut = pageByGroups(flat, (row) => row.group, page.page ?? 1, limit);
  return {
    kind: filters.kind,
    from: filters.from,
    to: filters.to,
    groups,
    total: {
      taxable: money(groups.reduce((sum, g) => sum + g.taxable, 0)),
      tax: money(groups.reduce((sum, g) => sum + g.tax, 0)),
      invoices: invoices.length + soldBack.length,
    },
    rows: flat.slice(cut.start, cut.end),
    count: flat.length,
    page: cut.page,
    pageCount: cut.pageCount,
    pageGroups: cut.segments.map((segment) => ({
      group: segment.key as RateGroup,
      continued: segment.continued,
      complete: segment.complete,
    })),
  };
}
