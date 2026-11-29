/** The invoice form, view and payment dialog on the document frame (docs/design/accounting-ui.md, "Làm lại 2"). */

export const doc = {
  chargesLine:
    'Mặt hàng {{item}}, dòng thuế {{tax}}: {{taxable}} × {{rate}}% = {{amount}}',
  datePlaceholder: 'Chọn ngày',
  dueBeyond:
    'Hạn trả vượt mẫu điều khoản {{days}} ngày; mẫu cho phép đến {{date}}. Lưu nháp vẫn được, người kiểm soát công nợ mới được giữ ngày này.',
  kinds: {
    label: 'Loại hoá đơn',
    sales: 'Bán hàng',
    purchase: 'Mua hàng',
    return: 'Trả hàng',
    debitNote: 'Điều chỉnh tăng',
  },
  chooseParty: {
    sales: 'Chọn khách hàng trước khi thêm dòng hàng.',
    purchase: 'Chọn nhà cung cấp trước khi thêm dòng hàng.',
  },
  items: {
    title: 'Dòng hàng',
    add: 'Thêm dòng hàng',
    row: 'Dòng {{row}}',
  },
  columns: {
    item: 'Mặt hàng',
    qty: 'Số lượng',
    rate: 'Đơn giá',
    percent: 'CK %',
    amount: 'Thành tiền',
    addDeduct: 'Cộng hay trừ',
    chargeType: 'Cách tính',
    account: 'Tài khoản',
    taxAmount: 'Tiền thuế',
    netAmount: 'Tiền hàng',
    itemRow: 'Dòng hàng',
    taxRow: 'Dòng thuế',
    taxable: 'Tính thuế trên',
    term: 'Điều khoản',
    scheduleAmount: 'Số tiền',
    mode: 'Hình thức',
    left: 'Còn lại',
    paid: 'Đã trả',
    advanceAmount: 'Tiền trước',
    allocated: 'Cấn vào hoá đơn',
  },
  discount: {
    title: 'Chiết khấu cả hoá đơn',
    percent: 'Chiết khấu %',
    amount: 'Chiết khấu (tiền)',
  },
  row: 'Dòng',
  rowOf: {
    items: 'Dòng hàng {{row}}',
    taxes: 'Dòng thuế {{row}}',
    paymentSchedule: 'Đợt trả {{row}}',
    advances: 'Khoản trả trước {{row}}',
  },
  referenceRow: 'Dòng {{row}} của chứng từ gốc',
  bar: {
    summary: '{{count}} dòng hàng',
  },
  terms: {
    title: 'Điều khoản và tiền trả trước',
  },
  saveApprove: 'Lưu và duyệt',
  progressPaid: 'Đã trả {{percent}}%',
  save: 'Lưu hoá đơn',
  yes: 'Có',
  cancelled: 'Hoá đơn đã huỷ: không còn ghi sổ. Nhân bản để lập lại.',
  afterApproval: {
    costCenter: 'Trung tâm chi phí',
    discountAccount: 'Tài khoản chiết khấu',
  },
  totalHead: {
    payable: 'Phải trả',
    grandTotal: 'Tổng cộng',
    returned: 'Hoàn lại',
  },
};

export const payDialog = {
  title: 'Ghi nhận thanh toán',
  refund: 'Hoàn tiền',
  save: 'Lập phiếu thu/chi',
  saveRefund: 'Lập phiếu hoàn tiền',
  amount: 'Số tiền',
  date: 'Ngày',
  account: 'Tài khoản',
  accountReceive: 'Tiền vào tài khoản',
  accountPay: 'Tiền ra từ tài khoản',
  accountRequired: 'Chọn tài khoản tiền.',
  amountRequired: 'Nhập số tiền lớn hơn 0.',
  tooMuch: 'Nhiều hơn số còn nợ.',
  note: 'Tạo phiếu nháp, chưa ghi sổ.',
  owedBack: '{{number}} cần hoàn lại {{amount}}.',
  owed: '{{number}} còn nợ {{amount}}.',
  open: 'Mở phiếu',
};
