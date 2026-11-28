import {
  BookOpenText,
  Hourglass,
  ReceiptText,
  Scale,
  UsersRound,
} from 'lucide-react';

/** The heading a report stands under on the Kế toán module's home (docs/design/accounting-ui.md 9). */
export type ReportGroup = 'books' | 'debts' | 'tax';

/** The reports the Kế toán module's home lists, with the route each is registered under (`routes.ts`). */
export const REPORT_ENTRIES = [
  {
    route: 'accountingGeneralLedger',
    key: 'generalLedger',
    path: '/accounting/reports/general-ledger',
    icon: BookOpenText,
    group: 'books',
  },
  {
    route: 'accountingTrialBalance',
    key: 'trialBalance',
    path: '/accounting/reports/trial-balance',
    icon: Scale,
    group: 'books',
  },
  {
    route: 'accountingAgingReceivable',
    key: 'agingReceivable',
    path: '/accounting/reports/aging-receivable',
    icon: Hourglass,
    group: 'debts',
  },
  {
    route: 'accountingAgingPayable',
    key: 'agingPayable',
    path: '/accounting/reports/aging-payable',
    icon: Hourglass,
    group: 'debts',
  },
  {
    route: 'accountingPartyLedger',
    key: 'partyLedger',
    path: '/accounting/reports/party-ledger',
    icon: UsersRound,
    group: 'debts',
  },
  {
    route: 'accountingTaxStatement',
    key: 'taxStatement',
    path: '/accounting/reports/tax-statement',
    icon: ReceiptText,
    group: 'tax',
  },
] as const;

export const REPORT_GROUPS: readonly ReportGroup[] = ['books', 'debts', 'tax'];
