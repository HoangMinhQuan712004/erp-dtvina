/** Add E2 wording (2026-11-30): what ERPNext's financial and aging reports have that this application's lacked. */

export const addE2 = {
  filters: {
    template: 'Report template',
    noTemplate: 'No template',
    detail: 'Account detail level',
    detailLevel: { summary: 'Summary', accountBreakdown: 'Account breakdown' },
  },
  aging: {
    groupByVoucherTitle: 'Group by voucher',
    groupByVoucher: 'Show a voucher as one row, whatever party account it is on',
    futureTitle: 'Future payments',
    future: 'Show the payments dated after the report day, set against each row',
    revaluationTitle: 'Revaluation journals',
    revaluation: 'Include the exchange rate revaluation journals',
    partyCurrencyTitle: 'In party currency',
    partyCurrency: 'Show the amounts in the currency of the party account, with its currency on each row',
    currency: 'Currency',
    futureRef: 'Future payment ref',
    futureAmount: 'Future payment amount',
    remainingBalance: 'Remaining balance',
    futureCard: 'Payments after the report day: {{ref}}, {{amount}}; {{left}} left',
  },
  chart: {
    summary: 'Chart of {{series}} for {{count}} periods.',
    series: {
      assets: 'Assets',
      liabilities: 'Liabilities',
      equity: 'Equity',
      income: 'Income',
      expense: 'Expenses',
      netProfit: 'Net profit / loss',
    },
  },
} as const;
