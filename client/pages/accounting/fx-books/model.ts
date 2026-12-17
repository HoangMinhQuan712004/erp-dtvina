/** `GET /api/accounting/reports/foreignBooks` (server/accounting/reports/fx-books.ts). */
export type FxBookKind = 'party' | 'payment';

export interface FxBalance {
  readonly fx: number;
  readonly base: number;
}

export interface FxBookLine {
  readonly id: string;
  readonly postingDate: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string;
  readonly voucherDate: string;
  readonly remarks: string;
  readonly counter: string;
  readonly rate: number | null;
  readonly discountDate: string | null;
  readonly debitFx: number;
  readonly debit: number;
  readonly creditFx: number;
  readonly credit: number;
  readonly balance: FxBalance;
}

export interface FxBookKey {
  readonly account: string;
  readonly accountNumber: string;
  readonly accountName: string;
  readonly party: string | null;
  readonly partyName: string | null;
  readonly currency: string;
}

export interface FxBook extends FxBookKey {
  readonly opening: FxBalance;
  readonly lines: readonly FxBookLine[];
  readonly total: {
    readonly debitFx: number;
    readonly debit: number;
    readonly creditFx: number;
    readonly credit: number;
  };
  readonly closing: FxBalance;
}

export interface FxBookAnswer {
  readonly form: { readonly code: string; readonly discount: boolean };
  readonly companyCurrency: string;
  readonly books: readonly FxBookKey[];
  readonly book: FxBook | null;
}
