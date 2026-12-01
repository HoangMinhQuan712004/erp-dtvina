/** Add E2 文案（2026-11-30）：ERPNext 的财务报表与账龄报表有、本应用此前缺少的部分。 */

export const addE2 = {
  filters: {
    template: '报表模板',
    noTemplate: '不使用模板',
    detail: '科目明细级别',
    detailLevel: { summary: '汇总', accountBreakdown: '按科目明细' },
  },
  aging: {
    groupByVoucherTitle: '按凭证分组',
    groupByVoucher: '每张凭证一行，无论在哪个往来科目上',
    futureTitle: '未来付款',
    future: '显示报告日之后的付款，并冲减各行',
    revaluationTitle: '重估分录',
    revaluation: '包含汇率重估分录',
    partyCurrencyTitle: '按往来方币种',
    partyCurrency: '金额按往来方科目的币种显示，每行标明币种',
    currency: '币种',
    futureRef: '未来付款参考',
    futureAmount: '未来付款金额',
    remainingBalance: '剩余余额',
    futureCard: '报告日之后的付款：{{ref}}，{{amount}}；剩余 {{left}}',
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
