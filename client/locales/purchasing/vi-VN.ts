/** Mua hàng's own words (server/purchasing/access.ts). */
export const purchasing = {
  permissions: {
    section: 'Mua hàng',
    settings: 'Thiết lập mua hàng',
    reports: 'Báo cáo mua hàng và công nợ phải trả',
    reconciliation: 'Đối trừ nhà cung cấp',
    actions: {
      view: 'Xem',
      read: 'Xem',
      update: 'Sửa',
      reconcile: 'Đối trừ',
      unreconcile: 'Gỡ đối trừ',
    },
  },
  errors: {
    PURCHASING_SETUP_INCOMPLETE:
      'Chưa thiết lập xong cho Mua hàng. Nhờ quản trị viên kiểm tra phần Công ty.',
    PURCHASING_ITEM_TAX_ONE_RATE:
      'Mẫu thuế mặt hàng chỉ nhận một dòng thuế suất.',
    PURCHASING_PAYMENT_KIND:
      'Ở đây chỉ ghi tiền trả hoặc thu của nhà cung cấp và khách hàng.',
  },
};
