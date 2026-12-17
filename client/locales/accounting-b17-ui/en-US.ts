/** U-B17 screen words: foreign currency, exchange rates, revaluation, finance books, bank guarantees; see `vi-VN.ts`. */

/** The list and the add box of the three catalogs (`catalogs.<key>`). */
export const catalogWords = {
  currency: {
    title: 'Currencies',
    description:
      'The currencies of the books. A voucher can be made in a currency only once it is switched on.',
    new: 'Add currency',
    newTitle: 'New currency',
    emptyTitle: 'No currencies yet',
    emptyText: 'Add a currency to make vouchers in a foreign currency.',
  },
  currencyExchange: {
    title: 'Exchange rates',
    description:
      'The rate of a pair of currencies on a date. A foreign currency voucher takes the latest rate not later than its date.',
    new: 'Add exchange rate',
    newTitle: 'New exchange rate',
    emptyTitle: 'No exchange rates yet',
    emptyText:
      'Add a rate for a pair and a date so foreign currency vouchers fill it in.',
  },
  financeBook: {
    title: 'Finance books',
    description:
      'The names of the books that hold their own entries, so reports can filter by book.',
    new: 'Add finance book',
    newTitle: 'New finance book',
    emptyTitle: 'No finance books yet',
    emptyText: 'Add a book when a group of entries must be kept apart.',
  },
};

/** Tab Tỷ giá của Cài đặt hệ thống › Kế toán (`accounting.fx`). */
export const fx = {
  tab: 'Exchange rates',
  footerIndex: 'A rate typed in the Exchange rates list is always kept.',
  on: 'On',
  off: 'Off',
  keySet: 'Set',
  source: {
    short: 'Rate source',
    title: 'Exchange rate source',
    description:
      'Where a rate comes from when none is saved for the day. A rate typed by hand is always kept.',
  },
  labels: {
    enabled: 'Use an outside source of rates',
    serviceProvider: 'Provider',
    apiEndpoint: 'Address',
    accessKey: 'Access key',
    reqParams: 'Parameters sent',
    resultKey: 'Result path',
  },
  hints: {
    enabled:
      'Off, a missing rate is an error and the person making the voucher types the rate.',
    serviceProvider: 'Pick a provider from the list or Custom.',
    apiEndpoint: 'Set by the provider.',
    apiEndpointCustom:
      'An https address that returns the rate. Use {transaction_date}, {from_currency}, {to_currency} for the day and the pair.',
    accessKey: 'This provider needs an access key.',
    accessKeySet: 'A key is set; type a new one to change it.',
    reqParams: 'Set by the provider.',
    reqParamsCustom:
      'One parameter a line, as key = value. Use {from_currency}, {to_currency}, {transaction_date}.',
    resultKey: 'Set by the provider.',
    resultKeyCustom:
      'One key a line, from the outside in, leading to the rate in the answer.',
  },
  vcb: {
    hint: 'Fetched every hour from 08:30. The rate is the average of the transfer buying price and the selling price.',
    lastFetch: 'Last fetch',
    never: 'Not fetched yet. Rates are fetched every hour from 08:30.',
    rates: 'Rates vouchers use now',
    rateLine: '{{currency}} {{rate}} of {{date}}',
    noRate: '{{currency}} has no rate',
    noCurrency: 'No foreign currency is switched on',
    using: 'Vouchers are using the rate of {{date}}.',
    usingNone: 'There is no rate yet; type it on the voucher.',
    errors: {
      timeout: 'Vietcombank took too long to answer.',
      network: 'Vietcombank could not be reached.',
      http: 'The Vietcombank site answered with an error.',
      format: 'The answer of Vietcombank could not be read.',
    },
  },
  providers: {
    'frankfurter.dev': 'frankfurter.dev',
    'exchangerate.host': 'exchangerate.host',
    'frankfurter.dev - v2': 'frankfurter.dev v2',
    Custom: 'Custom',
    Vietcombank: 'Vietcombank',
  },
};

/** Ô tiền tệ và tỷ giá của chứng từ. */
export const invoiceFx = {
  rateOfDay: 'Rate of {{date}}',
  rateSub: '{{to}} per 1 {{from}}',
  baseTotal: 'In company currency',
};

/** Foreign currency payments: the exchange gain or loss journals. */
export const payFx = {
  baseAmount: {
    receive: 'Amount received (company currency)',
    pay: 'Amount paid (company currency)',
    internalTransfer: 'Amount transferred (company currency)',
  },
  journals: 'Exchange gain or loss',
};

/** The revaluation screen (`accounting.revaluation`). */
export const revaluation = {
  new: 'Add revaluation',
  newTitle: 'New exchange rate revaluation',
  created: 'Revaluation created',
  createFailed: 'The revaluation could not be created',
  infoTab: 'Foreign balances',
  getEntries: 'Get entries',
  makeJournals: 'Make journal entries',
  reverse: 'Reverse',
  journals: 'Journal entries',
  failed: 'It could not be done. Try again later.',
  save: 'Save draft',
  advance: 'Prepayment',
  includeAdvances: 'Include prepayments to be returned',
  col: {
    provisioned: 'Provided for',
    balance: 'Balance',
    currentRate: 'Old rate',
    newRate: 'New rate',
    gainLoss: 'Gain or loss',
  },
};

/** The bank guarantee screen (`accounting.guaranteeScreen`). */
export const guaranteeScreen = {
  new: 'Add guarantee',
  newTitle: 'New bank guarantee',
  created: 'Guarantee created',
  createFailed: 'The guarantee could not be created',
  infoTab: 'Details',
  bank: 'Bank',
  margin: 'Margin and charges',
  save: 'Save draft',
};
