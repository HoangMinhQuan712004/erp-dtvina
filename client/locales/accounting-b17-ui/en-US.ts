/** U-B17 screen words: foreign currency, exchange rates, revaluation, finance books, bank guarantees; see `vi-VN.ts`. */

/** The list and the add box of the three catalogs (`catalogs.<key>`). */
export const catalogWords = {
  currency: {
    title: 'Currencies',
    description: 'The currencies of the books. A voucher can be made in a currency only once it is switched on.',
    new: 'Add currency',
    newTitle: 'New currency',
    emptyTitle: 'No currencies yet',
    emptyText: 'Add a currency to make vouchers in a foreign currency.',
  },
  currencyExchange: {
    title: 'Exchange rates',
    description: 'The rate of a pair of currencies on a date. A foreign currency voucher takes the latest rate not later than its date.',
    new: 'Add exchange rate',
    newTitle: 'New exchange rate',
    emptyTitle: 'No exchange rates yet',
    emptyText: 'Add a rate for a pair and a date so foreign currency vouchers fill it in.',
  },
  financeBook: {
    title: 'Finance books',
    description: 'The names of the books that hold their own entries, so reports can filter by book.',
    new: 'Add finance book',
    newTitle: 'New finance book',
    emptyTitle: 'No finance books yet',
    emptyText: 'Add a book when a group of entries must be kept apart.',
  },
};

/** Tab Tỷ giá của Cài đặt hệ thống › Kế toán (`accounting.fx`). */
export const fx = {
  tab: 'Exchange rates',
  footerIndex: 'The outside source is off by default: type rates in the Exchange rates catalog.',
  on: 'On',
  off: 'Off',
  keySet: 'Set',
  source: { short: 'Rate source', title: 'Exchange rate source', description: 'Where a rate comes from when none is saved for the day. A rate typed by hand is always kept.' },
  labels: {enabled: 'Use an outside source of rates', serviceProvider: 'Provider', apiEndpoint: 'Address', accessKey: 'Access key', reqParams: 'Parameters sent', resultKey: 'Result path'},
  hints: {
    enabled: 'Off, a missing rate is an error and the person making the voucher types the rate.',
    serviceProvider: 'Pick a provider from the list or Custom.',
    apiEndpoint: 'Set by the provider.',
    apiEndpointCustom: 'An https address that returns the rate. Use {transaction_date}, {from_currency}, {to_currency} for the day and the pair.',
    accessKey: 'This provider needs an access key.',
    accessKeySet: 'A key is set; type a new one to change it.',
    reqParams: 'Set by the provider.',
    reqParamsCustom: 'One parameter a line, as key = value. Use {from_currency}, {to_currency}, {transaction_date}.',
    resultKey: 'Set by the provider.',
    resultKeyCustom: 'One key a line, from the outside in, leading to the rate in the answer.',
  },
  providers: {'frankfurter.dev': 'frankfurter.dev', 'exchangerate.host': 'exchangerate.host', 'frankfurter.dev - v2': 'frankfurter.dev v2', 'Custom': 'Custom'},
  fetch: {
    label: 'Fetch on request',
    hint: 'Fetches today\'s rate for each enabled currency. Rates typed by hand are kept.',
    hintOff: 'Turn the outside source on and save first, then fetch.',
    button: 'Fetch rates now',
    result: '{{written}} rates written, {{skipped}} existing rates kept, {{failed}} fetches failed.',
    resultOff: 'The source is off so nothing was fetched. Turn it on and save first.',
    failed: 'The rates could not be fetched. Try again later.',
  },
  runs: {
    short: 'Recent fetches',
    title: 'Recent fetches',
    description: 'The times the system fetched rates, by day and pair, newest first.',
    day: 'Day',
    pair: 'Pair',
    status: 'Result',
    reason: 'Reason',
    empty: 'Nothing fetched yet.',
    states: {pending: 'Waiting', done: 'Done', failed: 'Failed'},
  },
};

/** Ô tiền tệ và tỷ giá của chứng từ. */
export const invoiceFx = {
  rateSub: '{{to}} per 1 {{from}}',
  baseTotal: 'In company currency',
};

/** Foreign currency payments: the exchange gain or loss journals and the retry button. */
export const payFx = {
  baseAmount: {
    receive: 'Amount received (company currency)',
    pay: 'Amount paid (company currency)',
    internalTransfer: 'Amount transferred (company currency)',
  },
  journals: 'Exchange gain or loss',
  notBooked: 'The exchange gain or loss journal of this voucher has not been made.',
  retry: 'Run again',
  retryFailed: 'The exchange gain or loss journal could not be made. Check the gain and loss accounts in the company settings and run again.',
};

/** The revaluation screen (`accounting.revaluation`). */
export const revaluation = {
  new: 'Add revaluation',
  newTitle: 'New exchange rate revaluation',
  created: 'Revaluation created',
  createFailed: 'The revaluation could not be created',
  infoTab: 'Details',
  cancelNote: 'Cancelling a revaluation does not cancel the journals made from it.',
  getEntries: 'Get entries',
  noRows: 'Press Get entries to fetch the foreign currency accounts with an exchange difference up to this date.',
  allowanceHint: 'The most rounding loss that is accepted, from 0 to under 1.',
  makeJournals: 'Make journal entries',
  reverse: 'Reverse',
  journals: 'Journal entries',
  failed: 'It could not be done. Try again later.',
  save: 'Save draft',
  saveApprove: 'Save and approve',
  col: {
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
  cancelNote: 'Cancelling a guarantee does not touch the books: a guarantee posts nothing.',
  bank: 'Bank',
  margin: 'Margin and charges',
  save: 'Save draft',
  saveApprove: 'Save and approve',
};
