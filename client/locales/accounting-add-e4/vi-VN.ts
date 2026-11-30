/** add-e4: cây kho, tiền tệ lập hoá đơn, tài khoản ngân hàng mặc định, website và ghi chú của khách hàng và nhà cung cấp. */

export const catalogFields = {
  emailId: 'Email',
  phoneNo: 'Số điện thoại',
  mobileNo: 'Số di động',
  addressLine1: 'Địa chỉ dòng 1',
  addressLine2: 'Địa chỉ dòng 2',
  city: 'Thành phố',
  state: 'Tỉnh / Bang',
  pin: 'Mã bưu chính (PIN)',
  parentWarehouse: 'Kho cha',
  accountManager: 'Người quản lý tài khoản',
  defaultCurrency: 'Tiền tệ lập hoá đơn',
  defaultBankAccount: 'Tài khoản ngân hàng của công ty',
  customerDetails: 'Ghi chú về khách hàng',
  supplierDetails: 'Ghi chú về nhà cung cấp',
};

export const errors = {
  ACCOUNTING_PARTY_BANK_ACCOUNT_NOT_COMPANY:
    'Đây không phải tài khoản ngân hàng của công ty; hãy chọn tài khoản của chính công ty.',
  ACCOUNTING_PARTY_BILLING_CURRENCY:
    'Tiền tệ lập hoá đơn phải là tiền tệ của công ty hoặc tiền tệ của tài khoản đối tượng.',
};

/** Biểu đồ nhiệt kỳ thanh toán của thuê bao (`render_billing_heatmap`, subscription.js 105 đến 228): tiêu đề, chú giải và chữ trong ô. */
export const subscriptionHeatmap = {
  heatmap: {
    title: 'Lịch sử thanh toán',
    aria: 'Lịch sử thanh toán của mười hai tháng, theo ngày',
    scrollHint: 'Vuốt ngang để xem các tháng còn lại.',
    outside: 'Ngoài thời hạn thuê bao',
    invoice: 'Hoá đơn {{number}}',
    draft: 'Hoá đơn nháp',
    status: {
      paid: 'Đã thanh toán',
      unpaid: 'Chưa thanh toán',
      overdue: 'Quá hạn',
      cancelled: 'Đã huỷ',
      refunded: 'Đã hoàn',
      planned: 'Dự kiến',
    },
  },
};

/** The list of every bank transaction (ERPNext's Bank Transaction list view). */
export const bankMessages = {
  transactions: { title: 'Giao dịch ngân hàng' },
};
