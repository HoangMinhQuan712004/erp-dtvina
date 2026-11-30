/** Add E2 wording (2026-11-30): what ERPNext's financial and aging reports have that this application's lacked. */

export const addE2 = {
  filters: {
    template: 'Report template',
    noTemplate: 'No template',
    detail: 'Account detail level',
    detailLevel: { summary: 'Summary', accountBreakdown: 'Account breakdown' },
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
