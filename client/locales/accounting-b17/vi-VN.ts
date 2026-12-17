/** Chữ của B17 (phần máy chủ): ngoại tệ, tỷ giá, đánh giá lại, sổ tài chính, bảo lãnh ngân hàng; xem `en-US.ts`. */

export const errors = {
  ACCOUNTING_FX_CURRENCY_CODE: 'Mã tiền tệ gồm ba chữ cái viết hoa (ISO 4217).',
  ACCOUNTING_FX_CURRENCY_INVALID: 'Tiền tệ không tồn tại.',
  ACCOUNTING_FX_CURRENCY_DISABLED: 'Tiền tệ đang tắt.',
  ACCOUNTING_FX_CURRENCY_IN_USE:
    'Tiền tệ đã được tài khoản, tỷ giá hoặc bút toán dùng.',
  ACCOUNTING_FX_BASE_CURRENCY_ON: 'Không tắt được tiền tệ của công ty.',
  ACCOUNTING_FX_LOCKED:
    'Không sửa được sau khi đã lưu; hãy xoá bản ghi và lập bản ghi khác.',
  ACCOUNTING_FX_RATE_NOT_POSITIVE: 'Tỷ giá phải lớn hơn 0.',
  ACCOUNTING_FX_SAME_CURRENCY:
    'Tiền tệ gốc và tiền tệ đích không được trùng nhau.',
  ACCOUNTING_FX_SIDES_REQUIRED: 'Tỷ giá phải áp dụng cho mua hoặc cho bán.',
  ACCOUNTING_FX_DATE_INVALID: 'Ngày giao dịch không phải là ngày.',
  ACCOUNTING_FX_RATE_MISSING:
    'Thiếu tỷ giá. Hãy tạo bản ghi Tỷ giá cho cặp tiền và ngày này, hoặc nhập tỷ giá.',
  ACCOUNTING_JE_EXCHANGE_RATE_REQUIRED: 'Nhập tỷ giá của dòng này.',
  ACCOUNTING_FX_GAIN_LOSS_CALLER:
    'Không có người để lập phiếu chênh lệch tỷ giá.',
  ACCOUNTING_FX_GAIN_LOSS_ACCOUNT:
    'Hãy chọn tài khoản lãi và lỗ tỷ giá ở Tài khoản mặc định trước.',
  ACCOUNTING_FX_SOURCE_INVALID: 'Nguồn tỷ giá chưa được cài đúng.',
  ACCOUNTING_FX_ACCESS_KEY: 'Nguồn tỷ giá này cần khoá truy cập.',
  ACCOUNTING_FX_SOURCE_FAILED: 'Nguồn tỷ giá không trả về tỷ giá.',
  ACCOUNTING_FX_FINANCE_BOOK_INVALID: 'Sổ tài chính không tồn tại.',
  ACCOUNTING_FX_FREQUENCY_INVALID: 'Chọn hằng ngày, hằng tuần hoặc hằng tháng.',
  ACCOUNTING_FX_STALE_DAYS: 'Số ngày cũ phải bắt đầu từ 1.',
  ACCOUNTING_FX_POSTING_DATE: 'Ngày đánh giá lại không phải là ngày.',
  ACCOUNTING_ERR_ALLOWANCE: 'Mức chấp nhận lỗ làm tròn phải từ 0 đến dưới 1.',
  ACCOUNTING_ERR_ACCOUNT: 'Tài khoản này không đánh giá lại được.',
  ACCOUNTING_ERR_NO_GAIN_LOSS:
    'Cần ít nhất một tài khoản có lãi hoặc lỗ tỷ giá.',
  ACCOUNTING_ERR_NO_ACCOUNTS:
    'Không có tài khoản ngoại tệ nào có số dư để đánh giá lại.',
  ACCOUNTING_ERR_NOTHING_TO_REVERSE:
    'Phiếu đánh giá lại này chưa có phiếu kế toán nào đã duyệt để đảo.',
  ACCOUNTING_ERR_REVERSE_DRAFT:
    'Lần đánh giá lại này đã có phiếu đảo đang ở trạng thái nháp. Hãy duyệt hoặc xoá phiếu đó trước.',
  ACCOUNTING_ERR_UNREALIZED_ACCOUNT:
    'Hãy chọn tài khoản lãi lỗ tỷ giá chưa thực hiện ở Tài khoản mặc định trước.',
  ACCOUNTING_ERR_NOT_APPROVED: 'Hãy duyệt phiếu đánh giá lại trước.',
  ACCOUNTING_BG_PARTY_REQUIRED: 'Chọn khách hàng hoặc nhà cung cấp.',
  ACCOUNTING_BG_NUMBER_REQUIRED: 'Nhập số thư bảo lãnh trước khi duyệt.',
  ACCOUNTING_BG_BENEFICIARY_REQUIRED: 'Nhập tên bên thụ hưởng trước khi duyệt.',
  ACCOUNTING_BG_BANK_REQUIRED:
    'Nhập ngân hàng hoặc tổ chức tín dụng trước khi duyệt.',
  ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT:
    "Muốn dùng sổ tài chính khác, hãy bỏ chọn 'Gồm cả bút toán của sổ mặc định'.",
  ACCOUNTING_PE_REFERENCE_CURRENCY:
    'Chứng từ được trả phải cùng loại tiền với phiếu.',
  ACCOUNTING_PE_BANK_CURRENCY:
    'Tài khoản ngân hàng không cùng loại tiền với tài khoản sổ.',
  ACCOUNTING_RECON_CURRENCY_MISMATCH:
    'Chỉ cấn trừ được hai chứng từ cùng loại tiền.',
  ACCOUNTING_SI_ADVANCE_CURRENCY:
    'Tiền trả trước phải cùng loại tiền với hoá đơn.',
  ACCOUNTING_PI_ADVANCE_CURRENCY:
    'Tiền trả trước phải cùng loại tiền với hoá đơn.',
  ACCOUNTING_JE_REFERENCE_CURRENCY:
    'Dòng này khác loại tiền với chứng từ được chọn.',
  ACCOUNTING_ERR_REVERSE_SETTLED:
    'Đã có khoản trả sau lần đánh giá lại. Huỷ phiếu trả đó trước.',
  ACCOUNTING_ERR_VOUCHER_REVALUED:
    'Chứng từ đã được đánh giá lại cuối kỳ. Đảo phiếu đánh giá lại trước.',
};

/** Tên loại danh mục (`catalogs.types`). */
export const catalogTypes = {
  currency: 'Tiền tệ',
  currencyExchange: 'Tỷ giá',
  financeBook: 'Sổ tài chính',
};

export const invoiceFields = {
  financeBook: 'Sổ tài chính',
};

export const journalEntryFields = {
  financeBook: 'Sổ tài chính',
};

export const currency = {
  moreGroup: 'Thông tin thêm',
  fields: {
    name: 'Mã tiền tệ',
    currencyName: 'Tên tiền tệ',
    symbol: 'Ký hiệu',
    symbolOnRight: 'Ký hiệu đứng sau số',
    fraction: 'Đơn vị lẻ',
    fractionUnits: 'Số đơn vị lẻ',
    smallestFractionValue: 'Giá trị lẻ nhỏ nhất',
  },
};

export const currencyExchange = {
  recordTitle: '{{fromCurrency}} sang {{toCurrency}} ngày {{date}}',
  fields: {
    date: 'Ngày',
    fromCurrency: 'Từ tiền tệ',
    toCurrency: 'Sang tiền tệ',
    exchangeRate: 'Tỷ giá',
    forBuying: 'Áp dụng khi mua',
    forSelling: 'Áp dụng khi bán',
  },
};

export const financeBook = {
  fields: {},
};

export const exchangeRateRevaluation = {
  title: 'Đánh giá lại tỷ giá',
  fields: {
    postingDate: 'Ngày ghi sổ',
    gainLossUnbooked: 'Lãi lỗ chưa ghi sổ',
    gainLossBooked: 'Lãi lỗ đã ghi sổ',
    totalGainLoss: 'Tổng lãi lỗ',
    roundingLossAllowance: 'Lỗ làm tròn cho phép',
    account: 'Tài khoản',
    partyType: 'Loại đối tác',
    party: 'Đối tác',
    accountCurrency: 'Tiền tệ tài khoản',
    balanceInAccountCurrency: 'Số dư theo tiền tài khoản',
    currentExchangeRate: 'Tỷ giá hiện tại',
    balanceInBaseCurrency: 'Số dư theo tiền công ty',
    newExchangeRate: 'Tỷ giá mới',
    newBalanceInBaseCurrency: 'Số dư mới theo tiền công ty',
    gainLoss: 'Lãi lỗ',
    zeroBalance: 'Về số dư 0',
    newBalanceInAccountCurrency: 'Số dư mới theo tiền tài khoản',
    bankAccount: 'Tài khoản ngân hàng',
    isAdvance: 'Tiền trả trước',
    provisionedAmount: 'Đã trích dự phòng',
  },
  lines: {
    accounts: 'Tài khoản',
  },
  options: {
    partyType: { customer: 'Khách hàng', supplier: 'Nhà cung cấp' },
  },
};

export const bankGuarantee = {
  title: 'Bảo lãnh ngân hàng',
  fields: {
    bgType: 'Loại',
    customer: 'Khách hàng',
    supplier: 'Nhà cung cấp',
    project: 'Dự án',
    amount: 'Số tiền',
    startDate: 'Ngày bắt đầu',
    validity: 'Hiệu lực (ngày)',
    endDate: 'Ngày hết hạn',
    bank: 'Ngân hàng',
    bankAccount: 'Tài khoản ngân hàng',
    account: 'Tài khoản kế toán',
    bankAccountNo: 'Số tài khoản ngân hàng',
    iban: 'IBAN',
    branchCode: 'Mã chi nhánh',
    swiftNumber: 'Mã SWIFT',
    moreInformation: 'Thông tin thêm',
    bankGuaranteeNumber: 'Số thư bảo lãnh',
    nameOfBeneficiary: 'Tên bên thụ hưởng',
    marginMoney: 'Tiền ký quỹ',
    charges: 'Phí',
    fixedDepositNumber: 'Số tiền gửi có kỳ hạn',
  },
  options: {
    bgType: {
      receiving: 'Nhận (từ khách hàng)',
      providing: 'Cấp (cho nhà cung cấp)',
    },
  },
};

/** Nhóm trong menu Kế toán (`catalogs.groups`). */
export const catalogGroups = { accountingCurrency: 'Tiền tệ và tỷ giá' };

/** Ô chọn tiền tệ của một danh mục (`accounting.currencyField`). */
export const currencyField = { option: '{{code}}, {{title}}' };
