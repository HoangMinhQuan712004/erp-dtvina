import type { DatabaseConnection } from '@nocobase/db';

import { numberOf } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';

/**
 * The tax a later document takes from the one before it (chủ dự án 2026-12-26, lỗi #266): the taxes template of the head,
 * the rows written by hand, each line's own item tax template. Rows that lines' templates brought are left out: the save
 * adds them again. ERPNext maps the tax table of the order onto the receipt, the delivery note and the invoice.
 */
export interface HeadTax {
  readonly template: string | null;
  readonly rows: readonly {
    readonly chargeType: string;
    readonly accountHead: string | null;
    readonly description: string | null;
    readonly rate: number;
    readonly taxAmount: number;
    readonly category: string | null;
    readonly addDeductTax: string | null;
    readonly includedInPrintRate: boolean;
    readonly rowId: string | null;
  }[];
  /** The item tax template of the one rate the head carries: for a line set beside lines of another rate. */
  readonly rateTemplate: string | null;
}

type Row = Record<string, unknown>;

export interface TaxTables {
  readonly head: string;
  readonly items: string;
  readonly taxes: string;
}

export const ORDER_TAX_TABLES = {
  purchase: {
    head: 'purchaseOrders',
    items: 'purchaseOrderItems',
    taxes: 'purchaseOrderTaxes',
  },
  sales: {
    head: 'salesOrders',
    items: 'salesOrderItems',
    taxes: 'salesOrderTaxes',
  },
} satisfies Record<string, TaxTables>;

/** The item tax template whose every account carries this rate. */
async function templateOfRate(
  tx: DatabaseConnection,
  rate: number,
): Promise<string | null> {
  const templates = await tx.query
    .selectFrom('itemTaxTemplates')
    .select(['id'])
    .where('active', '=', true)
    .where('vatKind', '=', 'byRate')
    .orderBy('name')
    .execute<Row>();
  if (!templates.length) return null;
  const details = await tx.query
    .selectFrom('itemTaxTemplateDetails')
    .selectAll()
    .where(
      'documentId',
      'in',
      templates.map((one) => String(one.id)),
    )
    .execute<Row>();
  const found = templates.find((one) => {
    const own = details.filter((row) => row.documentId === one.id);
    return own.length > 0 && own.every((row) => numberOf(row.taxRate) === rate);
  });
  return found ? String(found.id) : null;
}

/** The head taxes of each of these documents; a document with no tax of its own is left out. */
export async function headTaxes(
  tx: DatabaseConnection,
  tables: TaxTables,
  ids: readonly string[],
): Promise<Map<string, HeadTax>> {
  const unique = [...new Set(ids)].filter(Boolean);
  const out = new Map<string, HeadTax>();
  if (!unique.length) return out;
  const heads = await tx.query
    .selectFrom(tables.head)
    .select(['id', 'taxesAndCharges'])
    .where('id', 'in', unique)
    .execute<Row>();
  const taxes = await tx.query
    .selectFrom(tables.taxes)
    .selectAll()
    .where('documentId', 'in', unique)
    .orderBy('sort')
    .execute<Row>();
  for (const head of heads) {
    const id = String(head.id);
    const template = text(head.taxesAndCharges);
    const rows = taxes
      .filter((row) => row.documentId === id && !flag(row.setByItemTaxTemplate))
      .map((row) => ({
        chargeType: String(row.chargeType),
        accountHead: text(row.accountHead),
        description: text(row.description),
        rate: numberOf(row.rate),
        taxAmount: numberOf(row.taxAmount),
        category: text(row.category),
        addDeductTax: text(row.addDeductTax),
        includedInPrintRate: flag(row.includedInPrintRate),
        rowId: text(row.rowId),
      }));
    if (!template && !rows.length) continue;
    const [only] = rows;
    out.set(id, {
      template,
      rows,
      rateTemplate:
        rows.length === 1 && only?.chargeType === 'onNetTotal'
          ? await templateOfRate(tx, only.rate)
          : null,
    });
  }
  return out;
}

/** Each order line's own item tax template: what a line of its receipt or delivery note falls back on. */
export async function lineTemplates(
  tx: DatabaseConnection,
  table: string,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return new Map();
  const rows = await tx.query
    .selectFrom(table)
    .select(['id', 'itemTaxTemplate'])
    .where('id', 'in', unique)
    .execute<Row>();
  return new Map(
    rows.flatMap((row) => {
      const template = text(row.itemTaxTemplate);
      return template ? [[String(row.id), template] as const] : [];
    }),
  );
}
