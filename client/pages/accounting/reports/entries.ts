import { BookOpenText, Scale, UsersRound } from 'lucide-react';

/** The reports the Kế toán module's home lists, with the route each is registered under (`routes.ts`). */
export const REPORT_ENTRIES = [
  {
    route: 'accountingGeneralLedger',
    key: 'generalLedger',
    path: '/accounting/reports/general-ledger',
    icon: BookOpenText,
  },
  {
    route: 'accountingPartyLedger',
    key: 'partyLedger',
    path: '/accounting/reports/party-ledger',
    icon: UsersRound,
  },
  {
    route: 'accountingTrialBalance',
    key: 'trialBalance',
    path: '/accounting/reports/trial-balance',
    icon: Scale,
  },
] as const;
