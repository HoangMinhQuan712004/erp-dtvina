/** Words of the catalogs B13 and B15 added: the menu title, the list page and the add form read these under `catalogs.<key>` (U11-P1). */
export const catalogWords = {
  dunningType: {
    title: 'Dunning type',
    description: 'Fee, interest and letter text for each reminder.',
    new: 'Add dunning type',
    newTitle: 'New dunning type',
    emptyTitle: 'No dunning types yet',
    emptyText: 'Add a type to create dunning letters.',
  },
  bankAccountType: {
    title: 'Bank account type',
    description: 'Classifies bank accounts by nature, such as current or savings.',
    new: 'Add bank account type',
    newTitle: 'New bank account type',
    emptyTitle: 'No bank account types yet',
    emptyText: 'Add a type to classify bank accounts.',
  },
  bankAccountSubtype: {
    title: 'Bank account subtype',
    description: 'Splits a bank account type into smaller groups.',
    new: 'Add subtype',
    newTitle: 'New bank account subtype',
    emptyTitle: 'No bank account subtypes yet',
    emptyText: 'Add a subtype to split an account type.',
  },
  bankAccountBalance: {
    title: 'Statement closing balance',
    description: 'The closing balance printed on each bank account statement, for reconciliation.',
    new: 'Add closing balance',
    newTitle: 'New closing balance',
    emptyTitle: 'No closing balances yet',
    emptyText: 'Enter the statement closing balance to compare with the ledger.',
  },
  bankTransactionRule: {
    title: 'Bank transaction rule',
    description: 'Rules that match bank transactions to accounts, parties or documents automatically.',
    new: 'Add transaction rule',
    newTitle: 'New bank transaction rule',
    emptyTitle: 'No bank transaction rules yet',
    emptyText: 'Add a rule so bank transactions match automatically.',
  },
};
