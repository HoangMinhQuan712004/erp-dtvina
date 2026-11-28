import { isBlankLine, type LineDraft } from '../../catalogs/form-model.js';

/**
 * The lines the two "fill the table" buttons of a journal entry put in (docs/design/accounting-ui.md 7.1): the balance
 * sheet accounts of an opening entry, and the invoices of a write-off entry (`journal_entry.py`, `get_outstanding_invoices`).
 * Pure: the page reads the server, these shape what it read.
 */

export interface BalanceSheetAccount {
  readonly id: string;
  readonly name: string;
  readonly accountNumber: string | null;
  readonly accountType: string | null;
  readonly rootType: string | null;
}

export interface OutstandingInvoice {
  readonly id: string;
  readonly number: string | null;
  readonly postingDate: string | null;
  readonly party: string;
  readonly partyName: string | null;
  readonly account: string;
  readonly outstanding: number;
}

export type WriteOffBasis = 'receivable' | 'payable';

const PARTY_OF: Readonly<Record<string, string>> = {
  receivable: 'customer',
  payable: 'supplier',
};

/** Sums rounded to six places, as the server compares. */
const round = (value: number): number => Math.round(value * 1e6) / 1e6;

/**
 * One line for each account, the amounts empty: the person types the opening balance of the ones that have one and removes
 * the rest. A receivable or payable account already asks for who it is about, as when the account is picked by hand.
 */
export function balanceSheetLines(
  accounts: readonly BalanceSheetAccount[],
): LineDraft[] {
  return accounts.map((account) => {
    const party = account.accountType
      ? PARTY_OF[account.accountType]
      : undefined;
    return {
      key: `fill-account-${account.id}`,
      values: {
        account: account.id,
        accountType: account.accountType ?? '',
        reportType: 'balanceSheet',
        ...(party ? { partyType: party, party: '' } : {}),
        debitInAccountCurrency: '',
        creditInAccountCurrency: '',
      },
    };
  });
}

/**
 * A line for each invoice, taking its whole outstanding amount on the side that settles it (credit for a sales invoice,
 * debit for a purchase invoice), then one line with no account carrying the total on the other side: the person chooses
 * where the write-off goes (ERPNext leaves the account of that line empty too).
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
    },
  }));
  const total = round(
    invoices.reduce((sum, invoice) => sum + invoice.outstanding, 0),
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

/**
 * What the table holds after a fill. Adding keeps what the person typed and skips what is already there: an account that has
 * a line, an invoice that is named by one.
 */
export function afterFill(
  held: readonly LineDraft[],
  fresh: readonly LineDraft[],
  mode: 'replace' | 'append',
): LineDraft[] {
  if (mode === 'replace') return [...fresh];
  // An empty row the table started with is not "a line the person typed".
  const kept = held.filter((row) => !isBlankLine(row));
  const accounts = new Set(kept.map((row) => row.values.account));
  const invoices = new Set(kept.map((row) => row.values.referenceName));
  return [
    ...kept,
    ...fresh.filter((row) => {
      const { account, referenceName } = row.values;
      if (referenceName) return !invoices.has(referenceName);
      if (account) return !accounts.has(account);
      return true;
    }),
  ];
}
