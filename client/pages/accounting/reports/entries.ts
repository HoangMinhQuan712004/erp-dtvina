import {
  BookOpenText,
  Hourglass,
  ReceiptText,
  Scale,
  UsersRound,
} from 'lucide-react';

/** The reports that say what they hold: the Báo cáo subsystem's home shows the description under the name. */
export const REPORT_ENTRIES = [
  {
    route: 'accountingGeneralLedger',
    key: 'generalLedger',
    path: '/accounting/reports/general-ledger',
    icon: BookOpenText,
  },
  {
    route: 'accountingTrialBalance',
    key: 'trialBalance',
    path: '/accounting/reports/trial-balance',
    icon: Scale,
  },
  {
    route: 'accountingAgingReceivable',
    key: 'agingReceivable',
    path: '/accounting/reports/aging-receivable',
    icon: Hourglass,
  },
  {
    route: 'accountingAgingPayable',
    key: 'agingPayable',
    path: '/accounting/reports/aging-payable',
    icon: Hourglass,
  },
  {
    route: 'accountingPartyLedger',
    key: 'partyLedger',
    path: '/accounting/reports/party-ledger',
    icon: UsersRound,
  },
  {
    route: 'accountingTaxStatement',
    key: 'taxStatement',
    path: '/accounting/reports/tax-statement',
    icon: ReceiptText,
  },
] as const;
