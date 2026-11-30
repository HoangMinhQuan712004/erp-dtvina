/** add-e4: the warehouse tree, the billing currency, bank account, website and notes of a customer and a supplier. */

export const catalogFields = {
  emailId: 'Email address',
  phoneNo: 'Phone number',
  mobileNo: 'Mobile number',
  addressLine1: 'Address line 1',
  addressLine2: 'Address line 2',
  city: 'City',
  state: 'State / Province',
  pin: 'PIN',
  parentWarehouse: 'Parent warehouse',
  accountManager: 'Account manager',
  defaultCurrency: 'Billing currency',
  defaultBankAccount: 'Company bank account',
  customerDetails: 'Customer details',
  supplierDetails: 'Supplier details',
};

export const errors = {
  ACCOUNTING_PARTY_BANK_ACCOUNT_NOT_COMPANY:
    'This is not a bank account of the company; choose one of the company’s own.',
  ACCOUNTING_PARTY_BILLING_CURRENCY:
    'The billing currency must be the company currency or the currency of the party account.',
};

/** The billing heatmap of a subscription (`render_billing_heatmap`, subscription.js 105 to 228): its heading, the legend and the cell text. */
export const subscriptionHeatmap = {
  heatmap: {
    title: 'Billing history',
    aria: 'Billing history of twelve months, by day',
    scrollHint: 'Swipe sideways to see the other months.',
    outside: 'Outside the subscription',
    invoice: 'Invoice {{number}}',
    draft: 'Draft invoice',
    status: {
      paid: 'Paid',
      unpaid: 'Unpaid',
      overdue: 'Overdue',
      cancelled: 'Cancelled',
      refunded: 'Refunded',
      planned: 'Planned',
    },
  },
};

/** The list of every bank transaction (ERPNext's Bank Transaction list view). */
export const bankMessages = {
  transactions: { title: 'Bank transactions' },
};
