// Mua hàng nhập khẩu (docs/design/nhap-khau.md).

/** `accountingInvoice.import` */
export const form = {
  customsTitle: 'Tờ khai hải quan',
  taxTitle: 'Thuế khâu nhập khẩu (VND)',
  taxEmpty: 'Chọn mặt hàng để tính thuế khâu nhập khẩu.',
  columns: {
    customsValue: 'Trị giá tính thuế',
    dutyRate: '% thuế nhập khẩu',
    dutyAmount: 'Thuế nhập khẩu',
    vatRate: '% GTGT',
    vatAmount: 'Thuế GTGT',
  },
  notSubject: 'Không chịu thuế',
  sum: 'Cộng',
  rowName: 'Thuế nhập khẩu dòng {{row}}',
  panelGroup: 'Thuế khác và khấu trừ',
  duty: 'Thuế nhập khẩu',
  excise: 'Thuế tiêu thụ đặc biệt',
  environment: 'Thuế bảo vệ môi trường',
  vat: 'Thuế GTGT hàng nhập khẩu',
  exciseShort: 'Thuế tiêu thụ đặc biệt {{amount}}',
  environmentShort: 'Thuế bảo vệ môi trường {{amount}}',
  notDeductible: 'Thuế GTGT không được khấu trừ',
  notDeductibleValue: 'Không được khấu trừ',
  payable: 'Phải trả người bán',
  baseAmount: 'Quy đổi VND',
  cost: 'Giá gốc hàng (VND)',
  stateTitle: 'Nộp Nhà nước (VND)',
  statePayable: 'Tổng nộp',
  unpaid: 'Chưa nộp thuế GTGT nên hoá đơn chưa vào tờ khai thuế.',
  declaration: 'Tờ khai',
  declarationValue: '{{number}}, ngày {{date}}',
  offTitle: 'Tắt "Hàng nhập khẩu"?',
  offBody: 'Số tờ khai và thuế khâu nhập khẩu đã nhập sẽ bị xoá khỏi hoá đơn.',
  offKeep: 'Giữ lại',
  offConfirm: 'Tắt và xoá',
};

/** Joins `accounting.invoice.fields`. */
export const fields = {
  customsDeclarationDate: 'Ngày đăng ký tờ khai',
  customsDeclarationNo: 'Số tờ khai hải quan',
  customsExchangeRate: 'Tỷ giá hải quan',
  customsValue: 'Trị giá tính thuế',
  environmentTaxAmount: 'Thuế bảo vệ môi trường',
  exciseAmount: 'Thuế tiêu thụ đặc biệt',
  exciseRate: 'Thuế suất tiêu thụ đặc biệt',
  importDutyAmount: 'Thuế nhập khẩu',
  importDutyRate: 'Thuế suất nhập khẩu',
  importTaxReceiptNo: 'Số giấy nộp tiền',
  importVatAmount: 'Thuế GTGT hàng nhập khẩu',
  importVatDeductible: 'Thuế GTGT được khấu trừ',
  importVatPaidDate: 'Ngày nộp thuế GTGT',
  importVatRate: 'Thuế suất GTGT hàng nhập khẩu',
};

/** Joins `accounting.errors`. */
export const errors = {
  ACCOUNTING_PI_IMPORT_VAT_ROW:
    'Hoá đơn nhập khẩu không ghi thuế vào tài khoản 133 hay 333 ở "Thuế và phí". Hãy nhập ở bảng "Thuế khâu nhập khẩu".',
  ACCOUNTING_PI_IMPORT_AMOUNT_NEGATIVE: 'Thuế khâu nhập khẩu không được âm.',
  ACCOUNTING_PI_CUSTOMS_NO_REQUIRED: 'Hãy nhập số tờ khai hải quan.',
  ACCOUNTING_PI_CUSTOMS_DATE_REQUIRED: 'Hãy nhập ngày đăng ký tờ khai.',
  ACCOUNTING_PI_CUSTOMS_RATE_REQUIRED: 'Hãy nhập tỷ giá hải quan.',
  ACCOUNTING_PI_IMPORT_RECEIPT_REQUIRED:
    'Đã có ngày nộp thuế thì phải nhập số giấy nộp tiền.',
  ACCOUNTING_PI_IMPORT_ACCOUNT_REQUIRED:
    'Công ty chưa khai tài khoản thuế khâu nhập khẩu. Hãy khai ở tài khoản mặc định của công ty.',
  ACCOUNTING_PI_NOT_IMPORT:
    'Chỉ hoá đơn hàng nhập khẩu mới ghi ngày nộp thuế và số giấy nộp tiền.',
};
