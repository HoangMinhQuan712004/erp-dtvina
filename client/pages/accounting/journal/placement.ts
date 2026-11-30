/**
 * Where each stage-1 field of the journal entry stands on the document screen (docs/design/accounting-fields/so-va-thanh-toan.md
 * 4.1 and 4.2, docs/design/accounting-ui.md, "Làm lại 2"): the lists are the design's table, in the camelCase the server uses.
 * `tests/client/accounting-journal-doc.test.ts` counts them against the design's numbers and against the server's columns, so
 * a column added to the server and left off the screen fails there.
 *
 * `system` fields are columns the server writes (the title, the amounts in the company's currency, the id of the line a
 * reference came from): the screen has no cell for them and carries them unchanged. `company` of the design is no column here
 * (one company), which is why 4.1's 26 are 25 here.
 */
export const HEAD_PLACES = {
  /** "Đầu" (inputs, `voucherType` is the kind picker): the kind, the date, who is paid, how, and the bank's paper. */
  head: [
    'voucherType',
    'postingDate',
    'payToRecdFrom',
    'modeOfPayment',
    'chequeNo',
    'chequeDate',
    'writeOffBasedOn',
    'writeOffAmount',
  ],
  /** "Thông tin thêm" (fold): the bill, the flags, the remark, and what the entry reverses. */
  more: [
    'userRemark',
    'remark',
    'billNo',
    'billDate',
    'dueDate',
    'isOpening',
    'reversalOf',
    'isSystemGenerated',
    'customRemark',
  ],
  /** The lines table. */
  lines: ['accounts'],
  /** The balance block: read only, worked out from the lines. */
  balance: [
    'totalDebit',
    'totalCredit',
    'difference',
    'totalAmount',
    'totalAmountInWords',
  ],
  system: ['title', 'totalAmountCurrency'],
} as const;

/** The design's count of each group (4.1), `company` left out (see above). */
export const HEAD_PLACE_COUNTS = {
  head: 8,
  more: 9,
  lines: 1,
  balance: 5,
  system: 2,
} as const;

/** 4.2: the cells of a line. */
export const LINE_PLACES = {
  /** The five columns of the table (`partyType` is the party cell's own type, set by the account). */
  columns: [
    'account',
    'partyType',
    'party',
    'debitInAccountCurrency',
    'creditInAccountCurrency',
  ],
  /** Under the row, typed. */
  expansion: [
    'costCenter',
    'userRemark',
    'bankAccount',
    'referenceType',
    'referenceName',
    'isAdvance',
  ],
  /** Under the row, read only, drawn when they have a value. */
  readOnly: ['accountType', 'referenceDueDate', 'againstAccount'],
  system: [
    'debit',
    'credit',
    'referenceDetailNo',
    'advanceVoucherType',
    'advanceVoucherNo',
  ],
} as const;

/** 4.2's design count: 5 columns, 6 typed, 3 read only, 5 system. */
export const LINE_PLACE_COUNTS = {
  columns: 5,
  expansion: 6,
  readOnly: 3,
  system: 5,
} as const;

/**
 * Server fields the design's table does not list: whether the entry spans currencies, and each line's currency and rate.
 * This phase has one currency (the server refuses a mixed entry), so the screen has no cell for them and carries them
 * unchanged.
 */
export const CARRIED_HEAD = [
  'multiCurrency',
  // B17: the finance book the entry posts to (a second set of books); no cell yet, the draft keeps it and the server posts it.
  'financeBook',
  // B14: where the entry came from (a template, a repeat schedule); the server sets them.
  'fromTemplate',
  'autoRepeat',
  // B19: set while deferred revenue or expense entries are made.
  'processDeferredAccounting',
] as const;
export const CARRIED_LINE = [
  'accountCurrency',
  'exchangeRate',
  // B11: the dimension cells are drawn by the dimension components from the company's settings, not by the line places.
  'dimension1',
  'dimension2',
  'dimension3',
  'dimension4',
  'dimension5',
  'project',
] as const;

const all = (groups: Readonly<Record<string, readonly string[]>>): string[] =>
  Object.values(groups).flat();

/** Every head field the screen places, in one list. */
export const PLACED_HEAD_FIELDS = all(HEAD_PLACES);
/** Every line field the screen places, in one list. */
export const PLACED_LINE_FIELDS = all(LINE_PLACES);

/**
 * The cells a person types, for the count `edited` ("Đã sửa N ô"): what the screen works out itself (the totals, the title, the
 * amounts in the company's currency, what an account gives its line) is not an edit.
 */
export const DERIVED_HEAD: ReadonlySet<string> = new Set([
  ...HEAD_PLACES.balance,
  ...HEAD_PLACES.system,
  'remark',
]);
export const DERIVED_LINE: ReadonlySet<string> = new Set([
  ...LINE_PLACES.readOnly,
  ...LINE_PLACES.system,
  'reportType',
]);

/** The kinds the picker shows; every other type of entry is under "Khác". */
export const MAIN_KINDS = [
  'journalEntry',
  'bankEntry',
  'cashEntry',
  'openingEntry',
  'writeOffEntry',
] as const;
