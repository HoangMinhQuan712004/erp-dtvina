/** B17 文案(服务端部分):外币、汇率、重估、账簿、银行保函;参见 `en-US.ts`。 */

export const errors = {
  ACCOUNTING_FX_CURRENCY_CODE: '币种代码为三个大写字母(ISO 4217)。',
  ACCOUNTING_FX_CURRENCY_INVALID: '币种不存在。',
  ACCOUNTING_FX_CURRENCY_DISABLED: '该币种已停用。',
  ACCOUNTING_FX_CURRENCY_IN_USE: '该币种已被科目、汇率或分录使用。',
  ACCOUNTING_FX_BASE_CURRENCY_ON: '公司本位币不能停用。',
  ACCOUNTING_FX_LOCKED: '保存后不能修改;请删除该记录后重新建立。',
  ACCOUNTING_FX_RATE_NOT_POSITIVE: '汇率必须大于 0。',
  ACCOUNTING_FX_SAME_CURRENCY: '源币种与目标币种不能相同。',
  ACCOUNTING_FX_SIDES_REQUIRED: '汇率必须适用于买入或卖出。',
  ACCOUNTING_FX_DATE_INVALID: '交易日期无效。',
  ACCOUNTING_FX_RATE_MISSING:
    '缺少汇率。请为该币种对和日期建立汇率记录,或直接输入汇率。',
  ACCOUNTING_JE_EXCHANGE_RATE_REQUIRED: '请输入本行的汇率。',
  ACCOUNTING_FX_GAIN_LOSS_CALLER: '没有可用于生成汇兑损益凭证的人员。',
  ACCOUNTING_FX_GAIN_LOSS_ACCOUNT: '请先在“默认科目”中选择汇兑收益和损失科目。',
  ACCOUNTING_FX_SOURCE_INVALID: '汇率来源设置不正确。',
  ACCOUNTING_FX_ACCESS_KEY: '该汇率来源需要访问密钥。',
  ACCOUNTING_FX_SOURCE_FAILED: '汇率来源没有返回汇率。',
  ACCOUNTING_FX_FINANCE_BOOK_INVALID: '账簿不存在。',
  ACCOUNTING_FX_FREQUENCY_INVALID: '请选择每日、每周或每月。',
  ACCOUNTING_FX_STALE_DAYS: '过期天数应从 1 开始。',
  ACCOUNTING_FX_POSTING_DATE: '重估日期无效。',
  ACCOUNTING_ERR_ALLOWANCE: '舍入损失容差必须在 0 到 1 之间(不含 1)。',
  ACCOUNTING_ERR_ACCOUNT: '该科目不能重估。',
  ACCOUNTING_ERR_NO_GAIN_LOSS: '至少需要一个有汇兑损益的科目。',
  ACCOUNTING_ERR_NO_ACCOUNTS: '没有外币科目有余额可供重估。',
  ACCOUNTING_ERR_NOTHING_TO_REVERSE: '该重估没有已批准的凭证可冲回。',
  ACCOUNTING_ERR_REVERSE_DRAFT:
    '该重估已有一张待批准的冲回凭证草稿,请先批准或删除。',
  ACCOUNTING_ERR_UNREALIZED_ACCOUNT:
    '请先在“默认科目”中选择未实现汇兑损益科目。',
  ACCOUNTING_ERR_NOT_APPROVED: '请先批准重估单。',
  ACCOUNTING_BG_PARTY_REQUIRED: '请选择客户或供应商。',
  ACCOUNTING_BG_NUMBER_REQUIRED: '提交前请输入保函编号。',
  ACCOUNTING_BG_BENEFICIARY_REQUIRED: '提交前请输入受益人名称。',
  ACCOUNTING_BG_BANK_REQUIRED: '提交前请输入银行或金融机构。',
  ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT:
    '要使用其他账簿,请取消勾选“包含默认账簿分录”。',
  ACCOUNTING_PE_REFERENCE_CURRENCY: '被支付的单据必须与本付款的币种一致。',
  ACCOUNTING_PE_BANK_CURRENCY: '银行账户与总账科目的币种不一致。',
  ACCOUNTING_RECON_CURRENCY_MISMATCH: '只能核销同一币种的单据。',
  ACCOUNTING_SI_ADVANCE_CURRENCY: '预收款必须与发票币种一致。',
  ACCOUNTING_PI_ADVANCE_CURRENCY: '预付款必须与发票币种一致。',
  ACCOUNTING_JE_REFERENCE_CURRENCY: '该行与所选单据的币种不一致。',
  ACCOUNTING_ERR_REVERSE_SETTLED: '重估之后已有付款。请先取消该付款。',
  ACCOUNTING_ERR_VOUCHER_REVALUED: '该单据已做期末重估。请先冲回重估。',
};

/** 目录类型名称(`catalogs.types`)。 */
export const catalogTypes = {
  currency: '币种',
  currencyExchange: '汇率',
  financeBook: '账簿',
};

export const invoiceFields = {
  financeBook: '账簿',
};

export const journalEntryFields = {
  financeBook: '账簿',
};

export const currency = {
  moreGroup: '更多信息',
  fields: {
    name: '货币代码',
    currencyName: '币种名称',
    symbol: '符号',
    symbolOnRight: '符号在数字右侧',
    fraction: '辅币单位',
    fractionUnits: '辅币单位数',
    smallestFractionValue: '最小辅币面值',
  },
};

export const currencyExchange = {
  recordTitle: '{{date}} {{fromCurrency}} 兑 {{toCurrency}}',
  fields: {
    date: '日期',
    fromCurrency: '源币种',
    toCurrency: '目标币种',
    exchangeRate: '汇率',
    forBuying: '适用于买入',
    forSelling: '适用于卖出',
  },
};

export const financeBook = {
  fields: {},
};

export const exchangeRateRevaluation = {
  title: '汇率重估',
  fields: {
    postingDate: '记账日期',
    gainLossUnbooked: '未入账损益',
    gainLossBooked: '已入账损益',
    totalGainLoss: '损益合计',
    roundingLossAllowance: '舍入损失容差',
    account: '科目',
    partyType: '往来类型',
    party: '往来方',
    accountCurrency: '科目币种',
    balanceInAccountCurrency: '科目币种余额',
    currentExchangeRate: '当前汇率',
    balanceInBaseCurrency: '本位币余额',
    newExchangeRate: '新汇率',
    newBalanceInBaseCurrency: '新本位币余额',
    gainLoss: '损益',
    zeroBalance: '余额清零',
    newBalanceInAccountCurrency: '新科目币种余额',
    bankAccount: '银行账户',
    isAdvance: '预付款',
    provisionedAmount: '已计提坏账',
  },
  lines: {
    accounts: '科目',
  },
  options: {
    partyType: { customer: '客户', supplier: '供应商' },
  },
};

export const bankGuarantee = {
  title: '银行保函',
  fields: {
    bgType: '类型',
    customer: '客户',
    supplier: '供应商',
    project: '项目',
    amount: '金额',
    startDate: '开始日期',
    validity: '有效期(天)',
    endDate: '到期日期',
    bank: '银行',
    bankAccount: '银行账户',
    account: '会计科目',
    bankAccountNo: '银行账号',
    iban: 'IBAN',
    branchCode: '分行代码',
    swiftNumber: 'SWIFT 代码',
    moreInformation: '更多信息',
    bankGuaranteeNumber: '保函编号',
    nameOfBeneficiary: '受益人名称',
    marginMoney: '保证金',
    charges: '费用',
    fixedDepositNumber: '定期存款编号',
  },
  options: {
    bgType: { receiving: '收取(客户)', providing: '出具(供应商)' },
  },
};

/** Nhóm trong menu Kế toán (`catalogs.groups`). */
export const catalogGroups = { accountingCurrency: '货币与汇率' };

/** Ô chọn tiền tệ của một danh mục (`accounting.currencyField`). */
export const currencyField = { option: '{{code}}，{{title}}' };
