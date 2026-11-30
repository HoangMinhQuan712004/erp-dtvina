/** add-e1: the small fields ERPNext's masters have (include in gross, priority and estimated cost, the container flag and coordinates, the symbol and common code of a unit, the number format of a currency). */

export const catalogFields = {
  includeInGross: 'Include in gross',
  priority: 'Priority',
  estimatedCosting: 'Estimated cost',
  isContainer: 'Is container',
  latitude: 'Latitude',
  longitude: 'Longitude',
  symbol: 'Symbol',
  commonCode: 'Common code',
};

export const catalogOptions = {
  priority: {
    low: 'Low',
    medium: 'Medium',
    high: 'High',
  },
};

export const currencyFields = {
  numberFormat: 'Number format',
};

/** The formats are the same text in every language. */
export const currencyOptions = {
  numberFormat: {
    commaDot2: '#,###.##',
    dotComma2: '#.###,##',
    spaceDot2: '# ###.##',
    spaceComma2: '# ###,##',
    apostropheDot2: "#'###.##",
    commaSpaceDot2: '#, ###.##',
    indian: '#,##,###.##',
    commaDot3: '#,###.###',
    dot0: '#.###',
    comma0: '#,###',
  },
};

/** The Actions menu of an account's form (account.js). */
export const accountActions = {
  menu: 'Actions',
  merge: 'Merge account',
  rename: 'Update account name / number',
  toGroup: 'Convert to group',
  toLedger: 'Convert to non-group',
  failed: 'The change could not be made. Try again.',
  mergeTitle: 'Merge with an existing account',
  mergeAction: 'Merge',
  mergeText:
    '{{account}} goes and the account you choose takes its place, with its entries and sub-accounts. This cannot be undone.',
  into: 'Account that stays',
  noun: 'account',
  intoRequired: 'Choose the account to merge into.',
  merged: 'The accounts were merged.',
  renameTitle: 'Update account number / name',
  renameAction: 'Update',
  accountName: 'Account name',
  accountNumber: 'Account number',
  nameRequired: 'Enter the account name.',
  renamed: 'The account was updated.',
  convertedToGroup: 'The account is now a group.',
  convertedToLedger: 'The account is no longer a group.',
};
