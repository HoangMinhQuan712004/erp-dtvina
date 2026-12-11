// Imported goods (docs/design/nhap-khau.md).

/** `accountingInvoice.import` */
export const form = {
  customsTitle: 'Customs declaration',
  taxTitle: 'Import taxes (VND)',
  taxEmpty: 'Choose an item to work out the import taxes.',
  columns: {
    customsValue: 'Customs value',
    dutyRate: 'Duty %',
    dutyAmount: 'Import duty',
    vatRate: 'VAT %',
    vatAmount: 'VAT',
  },
  notSubject: 'Not subject to VAT',
  sum: 'Total',
  rowName: 'Import taxes of line {{row}}',
  panelGroup: 'Other taxes and deduction',
  duty: 'Import duty',
  excise: 'Excise tax',
  environment: 'Environment tax',
  vat: 'Import VAT',
  exciseShort: 'Excise {{amount}}',
  environmentShort: 'Environment tax {{amount}}',
  notDeductible: 'VAT not deductible',
  notDeductibleValue: 'Not deductible',
  payable: 'Payable to supplier',
  baseAmount: 'In VND',
  cost: 'Cost of goods (VND)',
  stateTitle: 'Payable to the State (VND)',
  statePayable: 'Total payable',
  unpaid:
    'Import VAT is not paid yet, so the invoice is not in the VAT return.',
  declaration: 'Declaration',
  declarationValue: '{{number}} of {{date}}',
  offTitle: 'Turn off "Imported goods"?',
  offBody:
    'The declaration number and the import taxes you entered will be removed from the invoice.',
  offKeep: 'Keep',
  offConfirm: 'Turn off and remove',
};

/** Joins `accounting.invoice.fields`. */
export const fields = {
  customsDeclarationDate: 'Declaration date',
  customsDeclarationNo: 'Customs declaration number',
  customsExchangeRate: 'Customs exchange rate',
  customsValue: 'Customs value',
  environmentTaxAmount: 'Environment tax',
  exciseAmount: 'Excise tax',
  exciseRate: 'Excise rate',
  importDutyAmount: 'Import duty',
  importDutyRate: 'Import duty rate',
  importTaxReceiptNo: 'Payment slip number',
  importVatAmount: 'Import VAT',
  importVatDeductible: 'VAT deductible',
  importVatPaidDate: 'VAT payment date',
  importVatRate: 'Import VAT rate',
};

/** Joins `accounting.errors`. */
export const errors = {
  ACCOUNTING_PI_IMPORT_VAT_ROW:
    'An import invoice takes no tax on account 133 or 333 under "Taxes and charges". Enter it in the import tax table.',
  ACCOUNTING_PI_IMPORT_AMOUNT_NEGATIVE: 'Import taxes cannot be negative.',
  ACCOUNTING_PI_CUSTOMS_NO_REQUIRED: 'Enter the customs declaration number.',
  ACCOUNTING_PI_CUSTOMS_DATE_REQUIRED: 'Enter the declaration date.',
  ACCOUNTING_PI_CUSTOMS_RATE_REQUIRED: 'Enter the customs exchange rate.',
  ACCOUNTING_PI_IMPORT_RECEIPT_REQUIRED:
    'Enter the payment slip number with the payment date.',
  ACCOUNTING_PI_IMPORT_ACCOUNT_REQUIRED:
    'The company has no account for import taxes. Set it in the company default accounts.',
  ACCOUNTING_PI_NOT_IMPORT:
    'Only an invoice of imported goods takes a tax payment date and slip number.',
};
