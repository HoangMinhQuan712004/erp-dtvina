/** Words of the catalog lists' quick tabs (docs/design/accounting-ui.md, "Làm lại 4"). */
export const messages = {
  tabs: {
    all: 'Tất cả',
    item: { goods: 'Hàng hoá', service: 'Dịch vụ' },
    customer: { company: 'Công ty', individual: 'Cá nhân' },
    supplier: { company: 'Công ty', individual: 'Cá nhân' },
    bankAccount: { true: 'Của công ty', false: 'Của đối tác' },
  },
  tree: { kind: 'Loại', group: 'Nhóm', leaf: 'Chi tiết' },
  home: {
    attention: 'Cần chú ý',
    attentionNone: 'Không có gì cần chú ý.',
    quickActions: 'Tạo nhanh',
    capped: '{{count}}+',
    items: {
      overdueSales: 'Hoá đơn bán quá hạn',
      draftSales: 'Hoá đơn bán nháp',
      unallocatedPayments: 'Thanh toán còn tiền chưa phân bổ',
      draftVouchers: 'Phiếu kế toán nháp',
      purchaseDueSoon: 'Hoá đơn mua đến hạn trong 7 ngày',
      draftPurchase: 'Hoá đơn mua nháp',
    },
  },
  groups: { catalogs: 'Danh mục', count_one: '{{count}} mục', count_other: '{{count}} mục' },
};
