/**
 * The shapes of the purchase journal S03a3-DN (Thông tư 99/2025/TT-BTC) and S03a3-DNN (Thông tư 133/2016/TT-BTC) as the screen reads
 * them, and the words of the form's heading. The printed form is a server template (`server/print/buying-journal-data.ts`).
 */
export interface JournalTotals {
  readonly goods: number;
  readonly materials: number;
  readonly other: number;
  readonly payable: number;
}
export interface JournalLine {
  readonly id: string;
  readonly postingDate: string;
  readonly voucherNumber: string;
  readonly voucherDate: string | null;
  readonly remarks: string;
  readonly goods: number;
  readonly materials: number;
  readonly others: readonly {
    readonly account: string;
    readonly amount: number;
  }[];
  readonly otherTotal: number;
  readonly payable: number;
}
export interface JournalPage {
  readonly number: number;
  readonly carriedIn: JournalTotals | null;
  readonly lines: readonly JournalLine[];
  readonly carriedOut: JournalTotals;
}
export interface Journal {
  readonly form: {
    readonly code: string;
    readonly signer: 'bookkeeper' | 'preparer';
  };
  readonly companyCurrency: string;
  readonly total: JournalTotals & { readonly lines: number };
  readonly pageCount: number;
  readonly page: JournalPage | null;
}

export function journalTitle(code: string): {
  readonly issued: readonly string[];
  readonly signer: string;
} {
  return code === 'S03a3-DNN'
    ? {
        issued: [
          '(Ban hành theo Thông tư số 133/2016/TT-BTC',
          'ngày 26/8/2016 của Bộ Tài chính)',
        ],
        signer: 'Người lập biểu',
      }
    : {
        issued: [
          '(Kèm theo Thông tư số 99/2025/TT-BTC',
          'ngày 27 tháng 10 năm 2025 của Bộ trưởng Bộ Tài chính)',
        ],
        signer: 'Người ghi sổ',
      };
}
