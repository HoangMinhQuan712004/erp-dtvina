/** Words of the catalog lists' quick tabs (docs/design/accounting-ui.md, "Làm lại 4"). */
export const messages = {
  tabs: {
    all: 'All',
    item: { goods: 'Goods', service: 'Services' },
    customer: { company: 'Companies', individual: 'Individuals' },
    supplier: { company: 'Companies', individual: 'Individuals' },
    bankAccount: { true: "The company's", false: "Partners'" },
  },
  tree: { kind: 'Type', group: 'Group', leaf: 'Detail' },
  home: {
    attention: 'Needs attention',
    attentionNone: 'Nothing needs attention.',
    quickActions: 'Create',
    capped: '{{count}}+',
    items: {
      overdueSales: 'Overdue sales invoices',
      draftSales: 'Draft sales invoices',
      unallocatedPayments: 'Payments with an unallocated amount',
      draftVouchers: 'Draft journal entries',
      purchaseDueSoon: 'Purchase invoices due in 7 days',
      draftPurchase: 'Draft purchase invoices',
    },
  },
  groups: { catalogs: 'Catalogs', count_one: '{{count}} item', count_other: '{{count}} items' },
};
