// 进口采购 (docs/design/nhap-khau.md)。

/** `accountingInvoice.import` */
export const form = {
  customsTitle: '海关报关单',
  taxTitle: '进口环节税 (VND)',
  taxEmpty: '选择物料后计算进口环节税。',
  columns: {
    customsValue: '完税价格',
    dutyRate: '关税率',
    dutyAmount: '关税',
    vatRate: '税率',
    vatAmount: '增值税',
  },
  notSubject: '不征税',
  sum: '合计',
  rowName: '第 {{row}} 行进口税',
  panelGroup: '其他税费与抵扣',
  duty: '关税',
  excise: '消费税',
  environment: '环境保护税',
  vat: '进口增值税',
  exciseShort: '消费税 {{amount}}',
  environmentShort: '环保税 {{amount}}',
  notDeductible: '进口增值税不可抵扣',
  notDeductibleValue: '不可抵扣',
  payable: '应付供应商',
  baseAmount: '折合 VND',
  cost: '货物成本 (VND)',
  stateTitle: '应缴国家税款 (VND)',
  statePayable: '应缴合计',
  unpaid: '进口增值税尚未缴纳，发票未计入增值税申报表。',
  declaration: '报关单',
  declarationValue: '{{number}}，日期 {{date}}',
  offTitle: '关闭"进口货物"？',
  offBody: '已录入的报关单号和进口环节税将从发票中删除。',
  offKeep: '保留',
  offConfirm: '关闭并删除',
};

/** Joins `accounting.invoice.fields`. */
export const fields = {
  customsDeclarationDate: '申报日期',
  customsDeclarationNo: '报关单号',
  customsExchangeRate: '海关汇率',
  customsValue: '完税价格',
  environmentTaxAmount: '环境保护税',
  exciseAmount: '消费税',
  exciseRate: '消费税税率',
  importDutyAmount: '关税',
  importDutyRate: '关税税率',
  importTaxReceiptNo: '缴款书号',
  importVatAmount: '进口增值税',
  importVatDeductible: '增值税可抵扣',
  importVatPaidDate: '增值税缴纳日期',
  importVatRate: '进口增值税税率',
};

/** Joins `accounting.errors`. */
export const errors = {
  ACCOUNTING_PI_IMPORT_VAT_ROW:
    '进口发票的“税费”表不能记入 133 或 333 科目。请在进口环节税表中录入。',
  ACCOUNTING_PI_IMPORT_AMOUNT_NEGATIVE: '进口环节税不能为负数。',
  ACCOUNTING_PI_CUSTOMS_NO_REQUIRED: '请输入报关单号。',
  ACCOUNTING_PI_CUSTOMS_DATE_REQUIRED: '请输入申报日期。',
  ACCOUNTING_PI_CUSTOMS_RATE_REQUIRED: '请输入海关汇率。',
  ACCOUNTING_PI_IMPORT_RECEIPT_REQUIRED: '填写缴税日期时必须填写缴款书号。',
  ACCOUNTING_PI_IMPORT_ACCOUNT_REQUIRED:
    '公司未设置进口环节税科目。请在公司默认科目中设置。',
  ACCOUNTING_PI_NOT_IMPORT: '只有进口货物发票才能填写缴税日期和缴款书号。',
};
