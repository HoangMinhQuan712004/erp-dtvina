import type { DatabaseConnection } from '@nocobase/db';

import { letterHeadParts } from './letter-head.js';

/**
 * What the print of a sales or purchase invoice reads besides the fields themselves: the letter head and the terms
 * (sales_invoice.json, purchase_invoice.json: `letter_head`, `tc_name`/`terms`), as ERPNext's standard print format shows them.
 */

export const INVOICE_TYPES: ReadonlySet<string> = new Set([
  'salesInvoice',
  'purchaseInvoice',
]);

type Row = Record<string, unknown>;

const text = (value: unknown): string =>
  typeof value === 'string' ? value : typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';

export { plainText } from './letter-head.js';

export interface InvoiceExtras {
  readonly invoiceTitle: string;
  readonly termsText: string;
  readonly letterHeadHeader: string;
  readonly letterHeadFooter: string;
  readonly letterHeadImage: string;
  readonly letterHeadFooterImage: string;
  /** Pixels the letter head asks for its pictures (0 when it names none). */
  readonly letterHeadImageWidth: number;
  readonly letterHeadImageHeight: number;
  readonly letterHeadFooterImageWidth: number;
  readonly letterHeadFooterImageHeight: number;
}

/** The title of the page is `fallbackTitle`, the type's own. */
export async function invoiceExtras(
  connection: DatabaseConnection,
  record: Readonly<Record<string, unknown>>,
  letterhead: boolean,
  fallbackTitle: string,
): Promise<InvoiceExtras> {
  const headId = letterhead ? text(record.letterHead) : '';
  const head = headId
    ? await connection.query
        .selectFrom('letterHeads')
        .selectAll()
        .where('id', '=', headId)
        .executeTakeFirst<Row>()
    : undefined;
  const parts = letterHeadParts(head);
  const top = parts.header;
  const bottom = parts.footer;
  return {
    invoiceTitle: fallbackTitle,
    termsText: text(record.terms),
    letterHeadHeader: top.text,
    letterHeadFooter: bottom.text,
    letterHeadImage: top.image,
    letterHeadFooterImage: bottom.image,
    letterHeadImageWidth: top.width,
    letterHeadImageHeight: top.height,
    letterHeadFooterImageWidth: bottom.width,
    letterHeadFooterImageHeight: bottom.height,
  };
}
