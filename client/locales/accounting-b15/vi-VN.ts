/** B15 words (server part): the bank transaction, the closing balance, the rules, the clearance tool; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_BANK_CURRENCY: 'Tiền tệ của giao dịch phải trùng tiền tệ của tài khoản ngân hàng.',
  ACCOUNTING_BANK_DUPLICATE_VOUCHER: 'Chứng từ này đã được khớp với giao dịch.',
  ACCOUNTING_BANK_FEE_BIGGER: 'Phí đã gồm không được lớn hơn số tiền rút.',
  ACCOUNTING_BANK_EXCLUDED_FEE_DEPOSIT: 'Không nhập phí ngoài (excluded fee) cho giao dịch tiền vào.',
  ACCOUNTING_BANK_EXCLUDED_FEE_BOTH: 'Phí ngoài chỉ đi với một trong hai: tiền vào hoặc tiền ra, không cả hai.',
  ACCOUNTING_BANK_NO_LEDGER_ACCOUNT: 'Tài khoản ngân hàng chưa có tài khoản kế toán.',
  ACCOUNTING_BANK_NOT_APPROVED: 'Giao dịch ngân hàng phải được duyệt.',
  ACCOUNTING_BANK_FULLY_RECONCILED: 'Giao dịch ngân hàng đã được đối chiếu hết.',
  ACCOUNTING_BANK_OVER_ALLOCATED: 'Số tiền phân bổ lớn hơn số tiền của giao dịch.',
  ACCOUNTING_BANK_NOT_AFFECTING: 'Chứng từ này không ghi vào tài khoản kế toán của tài khoản ngân hàng.',
  ACCOUNTING_BANK_INVALID_AMOUNT: 'Số tiền không hợp lệ.',
  ACCOUNTING_BANK_ACCOUNT_MISMATCH: 'Chứng từ thuộc tài khoản ngân hàng khác.',
  ACCOUNTING_BANK_VOUCHER_TYPE: 'Loại chứng từ này không khớp được với giao dịch ngân hàng.',
  ACCOUNTING_BANK_VOUCHER_NOT_FOUND: 'Chứng từ không tồn tại.',
  ACCOUNTING_BANK_VOUCHER_NOT_APPROVED: 'Chỉ khớp được chứng từ đã duyệt.',
  ACCOUNTING_BANK_DATE_RANGE: 'Từ ngày lớn hơn đến ngày.',
  ACCOUNTING_BANK_PARTY_REQUIRED: 'Loại đối tác và đối tác đi cùng nhau, và đối tác phải tồn tại.',
  ACCOUNTING_BANK_ENTRY_NOT_FOUND: 'Giao dịch không chứa chứng từ này.',
  ACCOUNTING_BANK_NOTHING_TO_ALLOCATE: 'Chứng từ không còn gì để phân bổ.',
  ACCOUNTING_BANK_TRANSFER_ACCOUNT: 'Chọn tài khoản ở phía bên kia của khoản chuyển.',
  ACCOUNTING_BANK_TRANSFER_DAYS: 'Số ngày tìm giao dịch chuyển khoản phải là số nguyên từ 0 đến 365.',
  ACCOUNTING_BANK_CLEARANCE_BEFORE_POSTING: 'Ngày tiền về không được trước ngày ghi sổ.',
  ACCOUNTING_BANK_CLEARANCE_TYPE: 'Chỉ đặt ngày tiền về cho phiếu thu chi, bút toán hoặc hóa đơn mua.',
  ACCOUNTING_BANK_CLEARANCE_NOT_BANK: 'Chứng từ này không nằm trong danh sách của tài khoản ngân hàng đang xử lý.',
  ACCOUNTING_BANK_CLEARANCE_DATES: 'Ngày tiền về không được trước ngày séc hoặc ngày tham chiếu.',
  ACCOUNTING_BANK_CLEARANCE_RECONCILED: 'Một giao dịch ngân hàng đang giữ chứng từ này: hãy bỏ đối chiếu trước.',
  ACCOUNTING_BANK_RULE_AMOUNTS: 'Số tiền tối thiểu không được lớn hơn tối đa.',
  ACCOUNTING_BANK_RULE_ACCOUNT: 'Chọn tài khoản kế toán cho luật.',
  ACCOUNTING_BANK_RULE_PARTY: 'Loại đối tác và đối tác đi cùng nhau.',
  ACCOUNTING_BANK_RULE_ACCOUNTS: 'Luật nhiều tài khoản cần ít nhất hai dòng.',
  ACCOUNTING_BANK_RULE_FORMULA: 'Công thức không hợp lệ.',
  ACCOUNTING_BANK_RULE_CONDITIONS: 'Luật cần ít nhất một điều kiện mô tả hoặc một giới hạn số tiền.',
  ACCOUNTING_BANK_RULE_REGEX: 'Biểu thức chính quy (regex) không hợp lệ.',
  ACCOUNTING_BANK_RULE_UNBALANCED: 'Các dòng do luật tạo ra không cân.',
  ACCOUNTING_BANK_BALANCE_DUPLICATE: 'Đã có số dư cuối kỳ cho tài khoản ngân hàng và ngày này.',
  ACCOUNTING_BANK_BALANCE_NOT_COMPANY: 'Chỉ đặt số dư cho tài khoản ngân hàng của công ty.',
  ACCOUNTING_BANK_STATEMENT_FORMAT: 'Không hỗ trợ định dạng file sao kê này.',
  ACCOUNTING_BANK_STATEMENT_EMPTY: 'File sao kê không có giao dịch nào.',
  ACCOUNTING_BANK_STATEMENT_MAPPING: 'Hãy ghép cột ngày và cột số tiền của sao kê.',
  ACCOUNTING_BANK_STATEMENT_DATE: 'Không đọc được một ngày trong sao kê.',
  ACCOUNTING_BANK_STATEMENT_AMOUNT: 'Không đọc được một số tiền trong sao kê.',
  ACCOUNTING_BANK_STATEMENT_PASSWORD: 'File sao kê có mật khẩu: thiếu hoặc sai mật khẩu.',
  ACCOUNTING_BANK_STATEMENT_DUPLICATE: 'Giao dịch này đã được nhập trước đó.',
  ACCOUNTING_BANK_CLEARANCE_FORBIDDEN: 'Bạn không có quyền đặt ngày tiền về.',
};

export const catalogTypes = {
  bankAccountType: 'Loại tài khoản ngân hàng',
  bankAccountSubtype: 'Phân loại tài khoản ngân hàng',
  bankAccountBalance: 'Số dư cuối kỳ theo sao kê',
  bankTransactionRule: 'Luật giao dịch ngân hàng',
};

export const catalogFields = {
  accountType: 'Loại tài khoản',
  accountSubtype: 'Phân loại tài khoản',
  statementPassword: 'Mật khẩu file sao kê',
  bankTransactionField: 'Trường của giao dịch ngân hàng',
  fileField: 'Tiêu đề cột trong file',
};

export const catalogOptions = {
  bankTransactionField: {
    date: 'Ngày',
    description: 'Diễn giải',
    referenceNumber: 'Số tham chiếu',
    transactionId: 'Mã giao dịch',
    transactionType: 'Loại giao dịch',
    deposit: 'Tiền vào (deposit)',
    withdrawal: 'Tiền ra (withdrawal)',
    bankPartyName: 'Tên bên đối ứng',
    bankPartyIban: 'IBAN bên đối ứng',
    bankPartyAccountNumber: 'Số tài khoản bên đối ứng',
    includedFee: 'Phí đã gồm trong số tiền',
    excludedFee: 'Phí ngoài số tiền',
  },
};

export const catalogLines = {
  bankTransactionMapping: 'Cột của sao kê',
};

export const permissions = {
  bankClearance: 'Ngày tiền về của ngân hàng',
};

export const permissionActions = {
  clear: 'Đặt ngày tiền về',
};

export const bankTransaction = {
  title: 'Giao dịch ngân hàng',
  lines: {
    paymentEntries: 'Chứng từ đã khớp',
  },
  fields: {
    date: 'Ngày',
    description: 'Diễn giải',
    referenceNumber: 'Số tham chiếu',
    transactionId: 'Mã giao dịch',
    transactionType: 'Loại giao dịch',
    deposit: 'Tiền vào (deposit)',
    withdrawal: 'Tiền ra (withdrawal)',
    bankPartyName: 'Tên bên đối ứng',
    bankPartyIban: 'IBAN bên đối ứng',
    bankPartyAccountNumber: 'Số tài khoản bên đối ứng',
    includedFee: 'Phí đã gồm trong số tiền',
    excludedFee: 'Phí ngoài số tiền',
    bankTransactionStatus: 'Tình trạng',
    bankAccount: 'Tài khoản ngân hàng',
    currency: 'Tiền tệ',
    allocatedAmount: 'Đã phân bổ',
    unallocatedAmount: 'Chưa phân bổ',
    partyType: 'Loại đối tác',
    party: 'Đối tác',
    isRuleEvaluated: 'Đã xét luật',
    matchedTransactionRule: 'Luật đã khớp',
    paymentDocument: 'Loại chứng từ',
    paymentEntry: 'Chứng từ',
    clearanceDate: 'Ngày tiền về',
    reconciliationType: 'Cách khớp',
  },
  options: {
    bankTransactionStatus: {
      pending: 'Chờ xử lý',
      settled: 'Đã tất toán',
      unreconciled: 'Chưa đối chiếu',
      reconciled: 'Đã đối chiếu',
      cancelled: 'Đã hủy',
    },
    partyType: {
      customer: 'Khách hàng',
      supplier: 'Nhà cung cấp',
    },
    paymentDocument: {
      paymentEntry: 'Phiếu thu chi',
      journalEntry: 'Bút toán',
      purchaseInvoice: 'Hóa đơn mua',
      bankTransaction: 'Giao dịch ngân hàng',
    },
    reconciliationType: {
      matched: 'Khớp có sẵn',
      voucherCreated: 'Tạo chứng từ từ giao dịch',
    },
  },
};

export const bankTransactionRule = {
  title: 'Luật giao dịch ngân hàng',
  lines: {
    descriptionRules: 'Điều kiện theo diễn giải',
    accounts: 'Tài khoản',
  },
  fields: {
    transactionType: 'Áp dụng cho',
    minAmount: 'Số tiền tối thiểu',
    maxAmount: 'Số tiền tối đa',
    ruleDescription: 'Ghi chú',
    classifyAs: 'Tạo',
    account: 'Tài khoản',
    partyType: 'Loại đối tác',
    party: 'Đối tác',
    priority: 'Thứ tự ưu tiên',
    bankEntryType: 'Kiểu bút toán ngân hàng',
    check: 'Kiểm tra',
    value: 'Nội dung',
    debit: 'Nợ (số tiền hoặc công thức)',
    credit: 'Có (số tiền hoặc công thức)',
    userRemark: 'Ghi chú',
  },
  options: {
    transactionType: {
      any: 'Bất kỳ',
      withdrawal: 'Tiền ra',
      deposit: 'Tiền vào',
    },
    classifyAs: {
      bankEntry: 'Bút toán ngân hàng',
      paymentEntry: 'Phiếu thu chi',
      transfer: 'Chuyển khoản nội bộ',
    },
    partyType: {
      customer: 'Khách hàng',
      supplier: 'Nhà cung cấp',
    },
    bankEntryType: {
      singleAccount: 'Một tài khoản',
      multipleAccounts: 'Nhiều tài khoản',
    },
    check: {
      contains: 'Chứa',
      startsWith: 'Bắt đầu bằng',
      endsWith: 'Kết thúc bằng',
      regex: 'Biểu thức chính quy',
    },
  },
};

export const bankAccountBalance = {
  title: 'Số dư cuối kỳ theo sao kê',
  fields: {
    bankAccount: 'Tài khoản ngân hàng',
    date: 'Ngày',
    balance: 'Số dư cuối kỳ',
  },
};
