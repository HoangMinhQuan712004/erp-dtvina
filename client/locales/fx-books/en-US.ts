/** The books of settlements in a foreign currency (S32-DN, S33-DN, S13-DNN, S14-DNN). */
export const messages = {
  party: {
    menu: 'Foreign currency ledger of buyers, sellers',
    title: 'Settlements with buyers (sellers) in foreign currency',
  },
  payment: {
    menu: 'Foreign currency settlements',
    title: 'Settlements in foreign currency',
  },
  filters: {
    partyType: 'Party type',
    anyPartyType: 'Any type',
    anyParty: 'Any party',
    currency: 'Currency',
    anyCurrency: 'Any currency',
    book: 'Book',
  },
  partyTypes: { customer: 'Buyer', supplier: 'Seller' },
  col: {
    postingDate: 'Posting date',
    voucher: 'Voucher',
    voucherNumber: 'Number',
    voucherDate: 'Date',
    remarks: 'Description',
    counter: 'Counter account',
    rate: 'Exchange rate',
    discountDate: 'Discount deadline',
    moved: 'Movements',
    balance: 'Balance',
    fx: 'Foreign',
    base: 'In VND',
  },
  opening: 'Opening balance',
  total: 'Total movements',
  closing: 'Closing balance',
  empty: 'No foreign currency debt in this period',
};
