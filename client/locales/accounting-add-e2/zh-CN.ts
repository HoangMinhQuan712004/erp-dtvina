/** Add E2 文案（2026-11-30）：ERPNext 的财务报表与账龄报表有、本应用此前缺少的部分。 */

export const addE2 = {
  filters: {
    template: '报表模板',
    noTemplate: '不使用模板',
    detail: '科目明细级别',
    detailLevel: { summary: '汇总', accountBreakdown: '按科目明细' },
  },
  chart: {
    summary: '{{series}}在 {{count}} 个期间的图表。',
    series: {
      assets: '资产',
      liabilities: '负债',
      equity: '所有者权益',
      income: '收入',
      expense: '费用',
      netProfit: '净利润 / 亏损',
    },
  },
} as const;
