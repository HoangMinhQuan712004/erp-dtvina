/** B15 words (server part): the bank transaction, the closing balance, the rules, the clearance tool; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_BANK_CURRENCY: '交易币种必须与银行账户的币种一致。',
  ACCOUNTING_BANK_DUPLICATE_VOUCHER: '该凭证已与此交易匹配。',
  ACCOUNTING_BANK_FEE_BIGGER: '含税费用不能大于支出金额。',
  ACCOUNTING_BANK_EXCLUDED_FEE_DEPOSIT: '存款不能录入外加费用。',
  ACCOUNTING_BANK_EXCLUDED_FEE_BOTH: '外加费用只能对应存款或支出之一，不能同时存在。',
  ACCOUNTING_BANK_NO_LEDGER_ACCOUNT: '该银行账户没有会计科目。',
  ACCOUNTING_BANK_NOT_APPROVED: '银行交易必须已审批。',
  ACCOUNTING_BANK_FULLY_RECONCILED: '银行交易已全部对账。',
  ACCOUNTING_BANK_OVER_ALLOCATED: '分配金额超过交易金额。',
  ACCOUNTING_BANK_NOT_AFFECTING: '该凭证不涉及此银行账户的会计科目。',
  ACCOUNTING_BANK_INVALID_AMOUNT: '金额无效。',
  ACCOUNTING_BANK_ACCOUNT_MISMATCH: '该凭证属于另一个银行账户。',
  ACCOUNTING_BANK_VOUCHER_TYPE: '此类凭证不能与银行交易匹配。',
  ACCOUNTING_BANK_VOUCHER_NOT_FOUND: '凭证不存在。',
  ACCOUNTING_BANK_VOUCHER_NOT_APPROVED: '只有已审批的凭证才能匹配。',
  ACCOUNTING_BANK_DATE_RANGE: '起始日期晚于结束日期。',
  ACCOUNTING_BANK_PARTY_REQUIRED: '往来方类型与往来方必须同时填写，且往来方必须存在。',
  ACCOUNTING_BANK_ENTRY_NOT_FOUND: '该交易不包含此凭证。',
  ACCOUNTING_BANK_NOTHING_TO_ALLOCATE: '该凭证没有可分配的金额。',
  ACCOUNTING_BANK_TRANSFER_ACCOUNT: '请选择转账对方账户。',
  ACCOUNTING_BANK_TRANSFER_DAYS: '转账匹配天数必须是 0 到 365 的整数。',
  ACCOUNTING_BANK_CLEARANCE_BEFORE_POSTING: '清算日期不能早于记账日期。',
  ACCOUNTING_BANK_CLEARANCE_TYPE: '清算日期只能设置在付款凭证、日记账分录或采购发票上。',
  ACCOUNTING_BANK_CLEARANCE_NOT_BANK: '该凭证不在当前清算的银行账户列表中。',
  ACCOUNTING_BANK_CLEARANCE_DATES: '清算日期不能早于支票或参考日期。',
  ACCOUNTING_BANK_CLEARANCE_RECONCILED: '有银行交易持有此凭证：请先取消对账。',
  ACCOUNTING_BANK_RULE_AMOUNTS: '最小金额不能大于最大金额。',
  ACCOUNTING_BANK_RULE_ACCOUNT: '请为规则选择会计科目。',
  ACCOUNTING_BANK_RULE_PARTY: '往来方类型与往来方必须同时填写。',
  ACCOUNTING_BANK_RULE_ACCOUNTS: '多科目规则至少需要两行。',
  ACCOUNTING_BANK_RULE_FORMULA: '公式无效。',
  ACCOUNTING_BANK_RULE_CONDITIONS: '规则至少需要一个描述条件或金额限制。',
  ACCOUNTING_BANK_RULE_REGEX: '正则表达式无效。',
  ACCOUNTING_BANK_RULE_UNBALANCED: '规则生成的分录借贷不平衡。',
  ACCOUNTING_BANK_BALANCE_DUPLICATE: '该银行账户该日期的期末余额已存在。',
  ACCOUNTING_BANK_BALANCE_NOT_COMPANY: '只能为公司银行账户设置余额。',
  ACCOUNTING_BANK_STATEMENT_FORMAT: '不支持此对账单文件格式。',
  ACCOUNTING_BANK_STATEMENT_EMPTY: '对账单文件中没有交易。',
  ACCOUNTING_BANK_STATEMENT_MAPPING: '请匹配对账单的日期列和金额列。',
  ACCOUNTING_BANK_STATEMENT_DATE: '无法读取对账单中的日期。',
  ACCOUNTING_BANK_STATEMENT_AMOUNT: '无法读取对账单中的金额。',
  ACCOUNTING_BANK_STATEMENT_PASSWORD: '对账单文件有密码保护：密码缺失或错误。',
  ACCOUNTING_BANK_STATEMENT_DUPLICATE: '此交易已导入过。',
  ACCOUNTING_BANK_CLEARANCE_FORBIDDEN: '您无权修改清算日期。',
};

export const catalogTypes = {
  bankAccountType: '银行账户类型',
  bankAccountSubtype: '银行账户子类型',
  bankAccountBalance: '对账单期末余额',
  bankTransactionRule: '银行交易规则',
};

export const catalogFields = {
  accountType: '账户类型',
  accountSubtype: '账户子类型',
  statementPassword: '对账单文件密码',
  bankTransactionField: '银行交易字段',
  fileField: '文件中的列标题',
};

export const catalogOptions = {
  bankTransactionField: {
    date: '日期',
    description: '说明',
    referenceNumber: '参考编号',
    transactionId: '交易编号',
    transactionType: '交易类型',
    deposit: '存入',
    withdrawal: '支出',
    bankPartyName: '对方名称',
    bankPartyIban: '对方 IBAN',
    bankPartyAccountNumber: '对方账号',
    includedFee: '含在金额内的费用',
    excludedFee: '金额外加费用',
  },
};

export const catalogLines = {
  bankTransactionMapping: '对账单列',
};

export const permissions = {
  bankClearance: '银行清算日期',
};

export const permissionActions = {
  clear: '设置清算日期',
};

export const bankTransaction = {
  title: '银行交易',
  lines: {
    paymentEntries: '已匹配凭证',
  },
  fields: {
    date: '日期',
    description: '说明',
    referenceNumber: '参考编号',
    transactionId: '交易编号',
    transactionType: '交易类型',
    deposit: '存入',
    withdrawal: '支出',
    bankPartyName: '对方名称',
    bankPartyIban: '对方 IBAN',
    bankPartyAccountNumber: '对方账号',
    includedFee: '含在金额内的费用',
    excludedFee: '金额外加费用',
    bankTransactionStatus: '状态',
    bankAccount: '银行账户',
    currency: '币种',
    allocatedAmount: '已分配金额',
    unallocatedAmount: '未分配金额',
    partyType: '往来方类型',
    party: '往来方',
    isRuleEvaluated: '已评估规则',
    matchedTransactionRule: '匹配的规则',
    paymentDocument: '凭证类型',
    paymentEntry: '凭证',
    clearanceDate: '清算日期',
    reconciliationType: '匹配方式',
  },
  options: {
    bankTransactionStatus: {
      pending: '待处理',
      settled: '已结清',
      unreconciled: '未对账',
      reconciled: '已对账',
      cancelled: '已取消',
    },
    partyType: {
      customer: '客户',
      supplier: '供应商',
    },
    paymentDocument: {
      paymentEntry: '付款凭证',
      journalEntry: '日记账分录',
      purchaseInvoice: '采购发票',
      bankTransaction: '银行交易',
    },
    reconciliationType: {
      matched: '已匹配',
      voucherCreated: '由交易生成凭证',
    },
  },
};

export const bankTransactionRule = {
  title: '银行交易规则',
  lines: {
    descriptionRules: '说明条件',
    accounts: '科目',
  },
  fields: {
    transactionType: '适用于',
    minAmount: '最小金额',
    maxAmount: '最大金额',
    ruleDescription: '备注',
    classifyAs: '生成',
    account: '科目',
    partyType: '往来方类型',
    party: '往来方',
    priority: '优先级',
    bankEntryType: '银行分录类型',
    check: '检查',
    value: '内容',
    debit: '借方（金额或公式）',
    credit: '贷方（金额或公式）',
    userRemark: '备注',
  },
  options: {
    transactionType: {
      any: '任意',
      withdrawal: '支出',
      deposit: '存入',
    },
    classifyAs: {
      bankEntry: '银行分录',
      paymentEntry: '付款凭证',
      transfer: '内部转账',
    },
    partyType: {
      customer: '客户',
      supplier: '供应商',
    },
    bankEntryType: {
      singleAccount: '单一科目',
      multipleAccounts: '多个科目',
    },
    check: {
      contains: '包含',
      startsWith: '开头为',
      endsWith: '结尾为',
      regex: '正则表达式',
    },
  },
};

export const bankAccountBalance = {
  title: '对账单期末余额',
  fields: {
    bankAccount: '银行账户',
    date: '日期',
    balance: '期末余额',
  },
};
