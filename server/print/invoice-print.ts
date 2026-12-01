import type { DatabaseConnection } from '@nocobase/db';

/**
 * What the print of a sales or purchase invoice reads besides the fields themselves: the letter head, the print heading, the terms and
 * the grouping of equal items (sales_invoice.json, purchase_invoice.json: `letter_head`, `select_print_heading`, `tc_name`/`terms`,
 * `group_same_items`), as ERPNext's standard print format shows them.
 */

export const INVOICE_TYPES: ReadonlySet<string> = new Set([
  'salesInvoice',
  'purchaseInvoice',
]);

type Row = Record<string, unknown>;

const text = (value: unknown): string =>
  typeof value === 'string' ? value : typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';

const number = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** The digits the stored decimals keep (scale 9), so a rate made from an amount stays as written. */
const fixed = (value: number): string => String(Math.round(value * 1e9) / 1e9);

/**
 * `group_similar_items` (accounts_controller.py:1490), run by `before_print` (:682) when `group_same_items` is on: the rows of one item
 * become one row at the place of its first, with the quantity and the amount (`fields_for_group_similar_items`, hooks.py:778) added up
 * and the rate made from them. The print only: the saved invoice keeps its rows.
 */
export function groupSameItems(rows: readonly Row[]): Row[] {
  const sums = new Map<string, { qty: number; amount: number }>();
  for (const row of rows) {
    const key = text(row.itemCode);
    const held = sums.get(key) ?? { qty: 0, amount: 0 };
    held.qty += number(row.qty);
    held.amount += number(row.amount);
    sums.set(key, held);
  }
  const seen = new Set<string>();
  const out: Row[] = [];
  for (const row of rows) {
    const key = text(row.itemCode);
    if (seen.has(key)) continue;
    seen.add(key);
    const held = sums.get(key)!;
    out.push({
      ...row,
      qty: fixed(held.qty),
      amount: fixed(held.amount),
      rate: held.qty ? fixed(held.amount / held.qty) : '0',
    });
  }
  return out;
}

const ENTITIES: Readonly<Record<string, string>> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

/** The words of a letter head's HTML: a Word template cannot draw HTML, so the header is its text, one line for each block. */
export function plainText(html: string): string {
  return html
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/giu, '')
    .replace(/<\s*(br|\/p|\/div|\/h[1-6]|\/tr|\/li)\b[^>]*>/giu, '\n')
    .replace(/<[^>]*>/gu, '')
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/gu, (entity) => ENTITIES[entity] ?? entity)
    .split('\n')
    .map((line) => line.replace(/\s+/gu, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

export interface InvoiceExtras {
  readonly invoiceTitle: string;
  readonly termsText: string;
  readonly letterHeadHeader: string;
  readonly letterHeadFooter: string;
  readonly letterHeadImage: string;
  readonly letterHeadFooterImage: string;
}

/** The title of the page is the print heading the invoice names (`select_print_heading`), else `fallbackTitle`, the type's own. */
export async function invoiceExtras(
  connection: DatabaseConnection,
  record: Readonly<Record<string, unknown>>,
  letterhead: boolean,
  fallbackTitle: string,
): Promise<InvoiceExtras> {
  const headingId = text(record.selectPrintHeading);
  const heading = headingId
    ? await connection.query
        .selectFrom('printHeadings')
        .select(['name'])
        .where('id', '=', headingId)
        .executeTakeFirst<{ name: string }>()
    : undefined;
  const headId = letterhead ? text(record.letterHead) : '';
  const head = headId
    ? await connection.query
        .selectFrom('letterHeads')
        .selectAll()
        .where('id', '=', headId)
        .executeTakeFirst<Row>()
    : undefined;
  const part = (kind: 'header' | 'footer'): { text: string; image: string } => {
    if (!head) return { text: '', image: '' };
    const source = text(kind === 'header' ? head.source : head.footerSource);
    if (source === 'image')
      return {
        text: '',
        image: text(kind === 'header' ? head.image : head.footerImage),
      };
    return {
      text: plainText(text(kind === 'header' ? head.content : head.footer)),
      image: '',
    };
  };
  const top = part('header');
  const bottom = part('footer');
  return {
    invoiceTitle: heading?.name ?? fallbackTitle,
    termsText: text(record.terms),
    letterHeadHeader: top.text,
    letterHeadFooter: bottom.text,
    letterHeadImage: top.image,
    letterHeadFooterImage: bottom.image,
  };
}
