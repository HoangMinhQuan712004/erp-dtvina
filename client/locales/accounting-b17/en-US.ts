/** B17 words (server part): foreign currency, exchange rates, revaluation, finance books, bank guarantee; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_FX_CURRENCY_CODE:
    'The code of a currency is three capital letters (ISO 4217).',
  ACCOUNTING_FX_CURRENCY_INVALID: 'The currency does not exist.',
  ACCOUNTING_FX_CURRENCY_DISABLED: 'The currency is switched off.',
  ACCOUNTING_FX_CURRENCY_IN_USE:
    'The currency is used by an account, an exchange rate or an entry.',
  ACCOUNTING_FX_BASE_CURRENCY_ON:
    'The currency of the company cannot be switched off.',
  ACCOUNTING_FX_LOCKED:
    'This cannot be changed after it is saved; delete the record and make another.',
  ACCOUNTING_FX_RATE_NOT_POSITIVE: 'The exchange rate must be greater than 0.',
  ACCOUNTING_FX_SAME_CURRENCY:
    'From Currency and To Currency cannot be the same.',
  ACCOUNTING_FX_SIDES_REQUIRED:
    'The rate must apply for buying or for selling.',
  ACCOUNTING_FX_DATE_INVALID: 'The transaction date is not a date.',
  ACCOUNTING_FX_RATE_MISSING:
    'The exchange rate is missing. Create a Currency Exchange record for this pair and date, or enter the rate.',
  ACCOUNTING_JE_EXCHANGE_RATE_REQUIRED: 'Enter the exchange rate of this line.',
  ACCOUNTING_FX_GAIN_LOSS_CALLER:
    'There is no person to make the exchange gain or loss journal for.',
  ACCOUNTING_FX_GAIN_LOSS_ACCOUNT:
    'Pick the exchange gain and loss accounts on Default accounts first.',
  ACCOUNTING_FX_SOURCE_INVALID:
    'The source of exchange rates is not set up correctly.',
  ACCOUNTING_FX_ACCESS_KEY:
    'This source of exchange rates needs an access key.',
  ACCOUNTING_FX_SOURCE_FAILED:
    'The source of exchange rates did not answer a rate.',
  ACCOUNTING_FX_FINANCE_BOOK_INVALID: 'The finance book does not exist.',
  ACCOUNTING_FX_FREQUENCY_INVALID: 'Choose daily, weekly or monthly.',
  ACCOUNTING_FX_STALE_DAYS: 'Stale Days should start from 1.',
  ACCOUNTING_FX_POSTING_DATE: 'The date of the revaluation is not a date.',
  ACCOUNTING_ERR_ALLOWANCE:
    'Rounding Loss Allowance should be between 0 and 1.',
  ACCOUNTING_ERR_ACCOUNT: 'The account cannot be revalued.',
  ACCOUNTING_ERR_NO_GAIN_LOSS:
    'At least one account with an exchange gain or loss is required.',
  ACCOUNTING_ERR_NO_ACCOUNTS:
    'No account in a foreign currency has a balance to revalue.',
  ACCOUNTING_ERR_NOTHING_TO_REVERSE:
    'There is no approved journal entry of this revaluation to reverse.',
  ACCOUNTING_ERR_REVERSE_DRAFT:
    'A reversing journal entry for this revaluation is already waiting as a draft. Approve or delete it first.',
  ACCOUNTING_ERR_UNREALIZED_ACCOUNT:
    'Pick the unrealized exchange gain or loss account on Default accounts first.',
  ACCOUNTING_ERR_NOT_APPROVED: 'Approve the revaluation first.',
  ACCOUNTING_BG_PARTY_REQUIRED: 'Select the customer or the supplier.',
  ACCOUNTING_BG_NUMBER_REQUIRED:
    'Enter the Bank Guarantee Number before submitting.',
  ACCOUNTING_BG_BENEFICIARY_REQUIRED:
    'Enter the name of the beneficiary before submitting.',
  ACCOUNTING_BG_BANK_REQUIRED:
    'Enter the bank or lending institution before submitting.',
  ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT:
    "To use a different finance book, please uncheck 'Include Default FB Entries'.",
  ACCOUNTING_PE_REFERENCE_CURRENCY:
    'The voucher paid must be in the currency of the payment.',
  ACCOUNTING_PE_BANK_CURRENCY:
    'The bank account is in another currency than the ledger account.',
  ACCOUNTING_RECON_CURRENCY_MISMATCH:
    'Only vouchers in the same currency can be matched.',
  ACCOUNTING_SI_ADVANCE_CURRENCY:
    'The prepayment must be in the currency of the invoice.',
  ACCOUNTING_PI_ADVANCE_CURRENCY:
    'The prepayment must be in the currency of the invoice.',
  ACCOUNTING_JE_REFERENCE_CURRENCY:
    'This row is in another currency than the voucher chosen.',
  ACCOUNTING_ERR_REVERSE_SETTLED:
    'A debt was paid after the revaluation. Cancel that payment first.',
  ACCOUNTING_ERR_VOUCHER_REVALUED:
    'The voucher was revalued at a period end. Reverse that revaluation first.',
};

/** The catalog type names (`catalogs.types`). */
export const catalogTypes = {
  currency: 'Currency',
  currencyExchange: 'Currency exchange rate',
  financeBook: 'Finance book',
};

export const invoiceFields = {
  financeBook: 'Finance book',
};

export const journalEntryFields = {
  financeBook: 'Finance book',
};

export const currency = {
  moreGroup: 'More',
  fields: {
    name: 'Currency code',
    currencyName: 'Currency name',
    symbol: 'Symbol',
    symbolOnRight: 'Symbol on the right',
    fraction: 'Fraction',
    fractionUnits: 'Fraction units',
    smallestFractionValue: 'Smallest fraction value',
  },
};

export const currencyExchange = {
  recordTitle: '{{fromCurrency}} to {{toCurrency}} on {{date}}',
  fields: {
    date: 'Date',
    fromCurrency: 'From currency',
    toCurrency: 'To currency',
    exchangeRate: 'Exchange rate',
    forBuying: 'For buying',
    forSelling: 'For selling',
  },
};

export const financeBook = {
  fields: {},
};

export const exchangeRateRevaluation = {
  title: 'Exchange rate revaluation',
  fields: {
    postingDate: 'Posting date',
    gainLossUnbooked: 'Gain or loss not booked',
    gainLossBooked: 'Gain or loss booked',
    totalGainLoss: 'Total gain or loss',
    roundingLossAllowance: 'Rounding loss allowance',
    account: 'Account',
    partyType: 'Party type',
    party: 'Party',
    accountCurrency: 'Account currency',
    balanceInAccountCurrency: 'Balance in account currency',
    currentExchangeRate: 'Current exchange rate',
    balanceInBaseCurrency: 'Balance in company currency',
    newExchangeRate: 'New exchange rate',
    newBalanceInBaseCurrency: 'New balance in company currency',
    gainLoss: 'Gain or loss',
    zeroBalance: 'Balance to zero',
    newBalanceInAccountCurrency: 'New balance in account currency',
    bankAccount: 'Bank account',
    isAdvance: 'Prepayment',
    provisionedAmount: 'Provided for',
  },
  lines: {
    accounts: 'Accounts',
  },
  options: {
    partyType: { customer: 'Customer', supplier: 'Supplier' },
  },
};

export const bankGuarantee = {
  title: 'Bank guarantee',
  fields: {
    bgType: 'Type',
    customer: 'Customer',
    supplier: 'Supplier',
    project: 'Project',
    amount: 'Amount',
    startDate: 'Start date',
    validity: 'Validity in days',
    endDate: 'End date',
    bank: 'Bank',
    bankAccount: 'Bank account',
    account: 'Account',
    bankAccountNo: 'Bank account number',
    iban: 'IBAN',
    branchCode: 'Branch code',
    swiftNumber: 'SWIFT number',
    moreInformation: 'More information',
    bankGuaranteeNumber: 'Bank guarantee number',
    nameOfBeneficiary: 'Name of the beneficiary',
    marginMoney: 'Margin money',
    charges: 'Charges',
    fixedDepositNumber: 'Fixed deposit number',
  },
  options: {
    bgType: { receiving: 'Receiving', providing: 'Providing' },
  },
};

/** Nhóm trong menu Kế toán (`catalogs.groups`). */
export const catalogGroups = { accountingCurrency: 'Currencies and rates' };

/** Ô chọn tiền tệ của một danh mục (`accounting.currencyField`). */
export const currencyField = { option: '{{code}}, {{title}}' };
