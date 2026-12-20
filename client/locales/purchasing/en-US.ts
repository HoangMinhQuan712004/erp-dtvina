export const purchasing = {
  permissions: {
    section: 'Buying',
    settings: 'Buying settings',
    reports: 'Buying reports and accounts payable',
    reconciliation: 'Supplier reconciliation',
    actions: {
      view: 'View',
      read: 'View',
      update: 'Edit',
      reconcile: 'Reconcile',
      unreconcile: 'Unreconcile',
    },
  },
  errors: {
    PURCHASING_SETUP_INCOMPLETE:
      'Buying is not set up yet. Ask an administrator to check the Company settings.',
    PURCHASING_ITEM_TAX_ONE_RATE:
      'An item tax template takes one rate row only.',
    PURCHASING_PAYMENT_KIND:
      'Only money paid to or received from a supplier or a customer is recorded here.',
  },
};
