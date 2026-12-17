/** B15 words (server part): the bank transaction, the closing balance, the rules, the clearance tool; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_BANK_VOUCHER_CURRENCY:
    'This account is in a third currency: make the voucher on its own screen.',
  ACCOUNTING_BANK_CURRENCY:
    'The currency of the transaction must be the currency of the bank account.',
  ACCOUNTING_BANK_DUPLICATE_VOUCHER:
    'This voucher is already matched to the transaction.',
  ACCOUNTING_BANK_FEE_BIGGER:
    'The included fee cannot be bigger than the withdrawal.',
  ACCOUNTING_BANK_EXCLUDED_FEE_DEPOSIT:
    'An excluded fee cannot be entered on a deposit.',
  ACCOUNTING_BANK_EXCLUDED_FEE_BOTH:
    'Enter either a deposit or a withdrawal with an excluded fee, not both.',
  ACCOUNTING_BANK_NO_LEDGER_ACCOUNT: 'The bank account has no ledger account.',
  ACCOUNTING_BANK_NOT_APPROVED: 'The bank transaction must be approved.',
  ACCOUNTING_BANK_FULLY_RECONCILED:
    'The bank transaction is already fully reconciled.',
  ACCOUNTING_BANK_OVER_ALLOCATED:
    'The allocated amount is more than the transaction amount.',
  ACCOUNTING_BANK_NOT_AFFECTING:
    'This voucher does not touch the ledger account of the bank account.',
  ACCOUNTING_BANK_INVALID_AMOUNT: 'The amount is not valid.',
  ACCOUNTING_BANK_ACCOUNT_MISMATCH:
    'The voucher belongs to another bank account.',
  ACCOUNTING_BANK_VOUCHER_TYPE:
    'This type of voucher cannot be matched to a bank transaction.',
  ACCOUNTING_BANK_VOUCHER_NOT_FOUND: 'The voucher does not exist.',
  ACCOUNTING_BANK_VOUCHER_NOT_APPROVED:
    'Only an approved voucher can be matched.',
  ACCOUNTING_BANK_DATE_RANGE: 'The from date is after the to date.',
  ACCOUNTING_BANK_PARTY_REQUIRED:
    'Party type and party go together and the party must exist.',
  ACCOUNTING_BANK_ENTRY_NOT_FOUND:
    'The transaction does not hold this voucher.',
  ACCOUNTING_BANK_NOTHING_TO_ALLOCATE:
    'The voucher has nothing left to allocate.',
  ACCOUNTING_BANK_TRANSFER_ACCOUNT:
    'Choose the account on the other side of the transfer.',
  ACCOUNTING_BANK_CLEARANCE_BEFORE_POSTING:
    'The clearance date cannot be before the posting date.',
  ACCOUNTING_BANK_CLEARANCE_TYPE:
    'A clearance date can be set only on a payment entry, journal entry or purchase invoice.',
  ACCOUNTING_BANK_CLEARANCE_NOT_BANK:
    'This voucher is not in the list of the bank account being cleared.',
  ACCOUNTING_BANK_CLEARANCE_DATES:
    'The clearance date cannot be before the cheque or reference date.',
  ACCOUNTING_BANK_CLEARANCE_RECONCILED:
    'A bank transaction holds this voucher: unreconcile it first.',
  ACCOUNTING_BANK_RULE_AMOUNTS:
    'The minimum amount cannot be more than the maximum amount.',
  ACCOUNTING_BANK_RULE_ACCOUNT: 'Choose a ledger account for the rule.',
  ACCOUNTING_BANK_RULE_PARTY: 'Party type and party go together.',
  ACCOUNTING_BANK_RULE_ACCOUNTS:
    'A rule with several accounts needs at least two rows.',
  ACCOUNTING_BANK_RULE_FORMULA: 'The formula is not valid.',
  ACCOUNTING_BANK_RULE_CONDITIONS:
    'A rule needs at least one description condition or an amount limit.',
  ACCOUNTING_BANK_RULE_REGEX: 'The regular expression is not valid.',
  ACCOUNTING_BANK_RULE_UNBALANCED: 'The rows the rule makes do not balance.',
  ACCOUNTING_BANK_BALANCE_DUPLICATE:
    'A closing balance for this bank account and day already exists.',
  ACCOUNTING_BANK_BALANCE_NOT_COMPANY:
    'The balance can only be set for a company bank account.',
  ACCOUNTING_BANK_STATEMENT_FORMAT:
    'The statement file format is not supported.',
  ACCOUNTING_BANK_STATEMENT_EMPTY: 'The statement file has no transactions.',
  ACCOUNTING_BANK_STATEMENT_MAPPING:
    'Map the date and the amount columns of the statement.',
  ACCOUNTING_BANK_STATEMENT_DATE: 'A date in the statement cannot be read.',
  ACCOUNTING_BANK_STATEMENT_AMOUNT:
    'An amount in the statement cannot be read.',
  ACCOUNTING_BANK_STATEMENT_PASSWORD:
    'The statement file is protected: the password is missing or wrong.',
  ACCOUNTING_BANK_CLEARANCE_FORBIDDEN: 'You may not change clearance dates.',
};

export const catalogTypes = {
  bankAccountType: 'Bank account type',
  bankAccountSubtype: 'Bank account subtype',
  bankAccountBalance: 'Closing balance as per statement',
  bankTransactionRule: 'Bank transaction rule',
};

export const catalogFields = {
  accountType: 'Account type',
  accountSubtype: 'Account subtype',
  statementPassword: 'Statement file password',
  bankTransactionField: 'Field of the bank transaction',
  fileField: 'Column heading in the file',
};

export const catalogOptions = {
  bankTransactionField: {
    date: 'Date',
    description: 'Description',
    referenceNumber: 'Reference number',
    transactionId: 'Transaction ID',
    transactionType: 'Transaction type',
    deposit: 'Deposit (money in)',
    withdrawal: 'Withdrawal (money out)',
    bankPartyName: 'Name of the other party',
    bankPartyIban: 'IBAN of the other party',
    bankPartyAccountNumber: 'Account number of the other party',
    includedFee: 'Included fee',
    excludedFee: 'Excluded fee',
  },
};

export const catalogLines = {
  bankTransactionMapping: 'Statement columns',
};

export const permissions = {
  bankClearance: 'Bank clearance dates',
};

export const permissionActions = {
  clear: 'Set clearance dates',
};

export const bankTransaction = {
  title: 'Bank transaction',
  lines: {
    paymentEntries: 'Matched vouchers',
  },
  fields: {
    date: 'Date',
    description: 'Description',
    referenceNumber: 'Reference number',
    transactionId: 'Transaction ID',
    transactionType: 'Transaction type',
    deposit: 'Deposit (money in)',
    withdrawal: 'Withdrawal (money out)',
    bankPartyName: 'Name of the other party',
    bankPartyIban: 'IBAN of the other party',
    bankPartyAccountNumber: 'Account number of the other party',
    includedFee: 'Included fee',
    excludedFee: 'Excluded fee',
    bankTransactionStatus: 'Status',
    bankAccount: 'Bank account',
    currency: 'Currency',
    allocatedAmount: 'Allocated amount',
    unallocatedAmount: 'Unallocated amount',
    partyType: 'Party type',
    party: 'Party',
    isRuleEvaluated: 'Rule evaluated',
    matchedTransactionRule: 'Matched rule',
    paymentDocument: 'Voucher type',
    paymentEntry: 'Voucher',
    clearanceDate: 'Clearance date',
    reconciliationType: 'How it was matched',
  },
  options: {
    bankTransactionStatus: {
      pending: 'Pending',
      settled: 'Settled',
      unreconciled: 'Unreconciled',
      reconciled: 'Reconciled',
      cancelled: 'Cancelled',
    },
    partyType: {
      customer: 'Customer',
      supplier: 'Supplier',
    },
    paymentDocument: {
      paymentEntry: 'Payment entry',
      journalEntry: 'Journal entry',
      purchaseInvoice: 'Purchase invoice',
      bankTransaction: 'Bank transaction',
    },
    reconciliationType: {
      matched: 'Matched',
      voucherCreated: 'Voucher created',
    },
  },
};

export const bankTransactionRule = {
  title: 'Bank transaction rule',
  lines: {
    descriptionRules: 'Description conditions',
    accounts: 'Accounts',
  },
  fields: {
    transactionType: 'Applies to',
    minAmount: 'Minimum amount',
    maxAmount: 'Maximum amount',
    ruleDescription: 'Note',
    classifyAs: 'Make a',
    account: 'Account',
    partyType: 'Party type',
    party: 'Party',
    priority: 'Priority',
    bankEntryType: 'Bank entry type',
    check: 'Check',
    value: 'Text',
    debit: 'Debit (amount or formula)',
    credit: 'Credit (amount or formula)',
    userRemark: 'Remark',
  },
  options: {
    transactionType: {
      any: 'Any',
      withdrawal: 'Withdrawal',
      deposit: 'Deposit',
    },
    classifyAs: {
      bankEntry: 'Bank entry',
      paymentEntry: 'Payment entry',
      transfer: 'Transfer',
    },
    partyType: {
      customer: 'Customer',
      supplier: 'Supplier',
    },
    bankEntryType: {
      singleAccount: 'Single account',
      multipleAccounts: 'Multiple accounts',
    },
    check: {
      contains: 'Contains',
      startsWith: 'Starts with',
      endsWith: 'Ends with',
      regex: 'Regular expression',
    },
  },
};

export const bankAccountBalance = {
  title: 'Closing balance as per statement',
  fields: {
    bankAccount: 'Bank account',
    date: 'Date',
    balance: 'Closing balance',
  },
};
