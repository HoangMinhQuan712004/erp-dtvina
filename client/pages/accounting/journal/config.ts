import { BookOpenText } from 'lucide-react';

import type { Condition, LineRules, Rule } from '../../catalogs/conditions.js';
import type { CatalogConfig, CatalogKey } from '../../catalogs/config.js';

/**
 * The journal entry's form (docs/design/accounting-ui.md 7.1; every stage-1 field of docs/design/accounting-fields/
 * so-va-thanh-toan.md 4.1 and 4.2). It is a document, not a catalog, so it is not in `CATALOG_CONFIGS` (no catalog route,
 * home card or picker follows from it); it borrows the catalog form's shape so the fields, the rules that show, require or
 * lock them, and the check before saving are the same code. The key is the document type's, which the form's option
 * endpoints and links use.
 */
export const JOURNAL_KEY = 'journalEntry';
const KEY = JOURNAL_KEY as unknown as CatalogKey;

/** `depends_on` of the type of entry (ERPNext `eval:doc.voucher_type == …`). */
const TYPE = (...types: string[]): Condition => ({
  field: 'voucherType',
  oneOf: types,
});
const BANK: Rule = TYPE('bankEntry');
const WRITE_OFF: Rule = TYPE('writeOffEntry');
const OPENING: Rule = TYPE('openingEntry');

/** What the line's account is for decides who the line is about: a party shows, and is required, on receivable and payable. */
const PARTY_ACCOUNT: Rule = {
  field: 'accountType',
  oneOf: ['receivable', 'payable'],
};

/**
 * The cells of the line table that follow other cells (`depends_on`, `mandatory_depends_on`, `read_only_depends_on` of
 * `journal_entry_account`). `reportType` is a value the line takes from the account the person chose (not a field of the
 * table: it is never sent), so a profit-and-loss account asks for its cost centre as ERPNext does.
 */
export const JOURNAL_LINE_RULES: LineRules = {
  depends: {
    partyType: PARTY_ACCOUNT,
    party: PARTY_ACCOUNT,
    referenceDueDate: { field: 'referenceType', filled: true },
  },
  mandatory: {
    partyType: PARTY_ACCOUNT,
    party: PARTY_ACCOUNT,
    costCenter: { field: 'reportType', oneOf: ['profitAndLoss'] },
    // A reference names the document it refers to, and the other way round.
    referenceName: { field: 'referenceType', filled: true },
  },
  // The due date of the referenced document is read from it, never typed.
  readOnly: { referenceDueDate: {} },
};

/** The fields above the lines. */
export const JOURNAL_HEAD: CatalogConfig = {
  key: KEY,
  icon: BookOpenText,
  columns: [],
  createAs: 'drawer',
  drawer: 'record',
  form: [
    {
      rows: [
        ['voucherType', 'postingDate'],
        ['chequeNo', 'chequeDate'],
        ['payToRecdFrom', 'modeOfPayment'],
        'isOpening',
        ['writeOffBasedOn', 'writeOffAmount'],
      ],
    },
  ],
  money: ['writeOffAmount'],
  depends: { writeOffBasedOn: WRITE_OFF, writeOffAmount: WRITE_OFF },
  mandatory: { chequeNo: BANK, chequeDate: BANK },
  // An opening entry is an opening entry: the flag is forced (journal_entry.py:142), so the switch is locked.
  readOnlyWhen: { isOpening: OPENING },
  lineRules: { accounts: JOURNAL_LINE_RULES },
};

/** The bill fields, folded under "Thông tin hoá đơn" until the person opens them or one of them holds a value. */
export const JOURNAL_BILL: CatalogConfig = {
  ...JOURNAL_HEAD,
  form: [{ rows: [['billNo', 'billDate'], 'dueDate'] }],
  money: [],
  depends: {},
  mandatory: {},
  readOnlyWhen: {},
  lineRules: {},
};

/** The words under the lines: whether the remark is typed or made up, and what the entry reverses. */
export const JOURNAL_REMARK: CatalogConfig = {
  ...JOURNAL_HEAD,
  form: [{ rows: ['userRemark', 'customRemark', 'remark'] }],
  money: [],
  depends: {},
  mandatory: {},
  // The remark is written by the server unless the person turns the switch on (`read_only_depends_on: !custom_remark`).
  readOnlyWhen: { remark: { field: 'customRemark', filled: false } },
  lineRules: {},
};

/** Entry types whose empty table starts with the company's cash or bank account (`journal_entry.js`, `voucher_type`). */
export const DEFAULT_ACCOUNT_BY_TYPE: Readonly<
  Record<string, 'defaultBankAccount' | 'defaultCashAccount'>
> = {
  bankEntry: 'defaultBankAccount',
  cashEntry: 'defaultCashAccount',
};
