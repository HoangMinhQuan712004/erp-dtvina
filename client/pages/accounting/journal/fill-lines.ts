import type { LineDraft } from '../../catalogs/form-model.js';

/**
 * The lines "Lấy hoá đơn còn nợ" of a write-off entry puts in (`journal_entry.py` `get_outstanding_invoices`).
 * Pure: the page reads the server, this shapes what it read.
 */

export interface OutstandingInvoice {
  readonly id: string;
  readonly number: string | null;
  readonly postingDate: string | null;
  readonly party: string;
  readonly partyName: string | null;
  readonly account: string;
  readonly outstanding: number;
  readonly currency: string;
  readonly bookValue: number;
  readonly exchangeRate: number;
}

export type WriteOffBasis = 'receivable' | 'payable';

const PARTY_OF: Readonly<Record<string, string>> = {
  receivable: 'customer',
  payable: 'supplier',
};

/** Sums rounded to six places, as the server compares. */
const round = (value: number): number => Math.round(value * 1e6) / 1e6;

/**
 * A line for each invoice, taking its whole outstanding amount on the side that settles it (credit for a sales invoice,
 * debit for a purchase invoice), then one line with no account carrying the total on the other side: the person chooses
 * where the write-off goes (ERPNext leaves the account of that line empty too). A debt in another currency keeps its currency
 * and booked rate on its line; the last line is the total of the booked values, in the company's currency.
 */
export function writeOffLines(
  invoices: readonly OutstandingInvoice[],
  basis: WriteOffBasis,
): LineDraft[] {
  const sales = basis === 'receivable';
  const rows: LineDraft[] = invoices.map((invoice) => ({
    key: `fill-invoice-${invoice.id}`,
    values: {
      account: invoice.account,
      accountType: basis,
      reportType: 'balanceSheet',
      partyType: PARTY_OF[basis] ?? '',
      party: invoice.party,
      referenceType: sales ? 'salesInvoice' : 'purchaseInvoice',
      referenceName: invoice.id,
      debitInAccountCurrency: sales ? '' : String(invoice.outstanding),
      creditInAccountCurrency: sales ? String(invoice.outstanding) : '',
      ...(invoice.exchangeRate === 1
        ? {}
        : {
            accountCurrency: invoice.currency,
            exchangeRate: String(invoice.exchangeRate),
          }),
    },
  }));
  const total = round(
    invoices.reduce((sum, invoice) => sum + invoice.bookValue, 0),
  );
  rows.push({
    key: 'fill-invoice-balance',
    values: {
      debitInAccountCurrency: sales ? String(total) : '',
      creditInAccountCurrency: sales ? '' : String(total),
    },
  });
  return rows;
}
