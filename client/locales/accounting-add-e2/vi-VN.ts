/** Từ ngữ add E2 (2026-11-30): những chỗ báo cáo tài chính và tuổi nợ của ERPNext có mà app này còn thiếu. */

export const addE2 = {
  filters: {
    template: 'Mẫu báo cáo',
    noTemplate: 'Không dùng mẫu',
    detail: 'Mức chi tiết tài khoản',
    detailLevel: { summary: 'Tóm tắt', accountBreakdown: 'Chi tiết từng tài khoản' },
  },
  chart: {
    summary: 'Biểu đồ {{series}} qua {{count}} kỳ.',
    series: {
      assets: 'Tài sản',
      liabilities: 'Nợ phải trả',
      equity: 'Vốn chủ sở hữu',
      income: 'Thu nhập',
      expense: 'Chi phí',
      netProfit: 'Lãi / lỗ ròng',
    },
  },
} as const;
