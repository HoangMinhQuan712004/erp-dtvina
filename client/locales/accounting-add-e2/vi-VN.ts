/** Từ ngữ add E2 (2026-11-30): những chỗ báo cáo tài chính và tuổi nợ của ERPNext có mà app này còn thiếu. */

export const addE2 = {
  filters: {
    template: 'Mẫu báo cáo',
    noTemplate: 'Không dùng mẫu',
    detail: 'Mức chi tiết tài khoản',
    detailLevel: { summary: 'Tóm tắt', accountBreakdown: 'Chi tiết từng tài khoản' },
  },
  aging: {
    groupByVoucherTitle: 'Nhóm theo chứng từ',
    groupByVoucher: 'Mỗi chứng từ một dòng, dù nằm trên tài khoản công nợ nào',
    futureTitle: 'Thanh toán tương lai',
    future: 'Hiện các khoản thanh toán ghi sau ngày báo cáo, trừ vào từng dòng',
    revaluationTitle: 'Bút toán đánh giá lại',
    revaluation: 'Gồm các bút toán đánh giá lại tỷ giá',
    partyCurrencyTitle: 'Theo tiền của đối tượng',
    partyCurrency: 'Hiện số theo tiền của tài khoản đối tượng, mỗi dòng ghi tiền tệ',
    currency: 'Tiền tệ',
    futureRef: 'Tham chiếu thanh toán tương lai',
    futureAmount: 'Số tiền thanh toán tương lai',
    remainingBalance: 'Số dư còn lại',
    futureCard: 'Thanh toán sau ngày báo cáo: {{ref}}, {{amount}}; còn lại {{left}}',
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
