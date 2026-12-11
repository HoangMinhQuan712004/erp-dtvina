export const messages = {
  groups: {
    contact: 'Contact and address',
    notes: 'Notes',
    fixedAsset: 'Fixed asset',
    deferred: 'Deferral over periods',
    hold: 'Hold on transactions',
    moreInfo: 'More information',
    international: 'International numbers',
  },
  foldNone: 'None',
  foldRows: '{{count}} rows',
  foldOthers: '+{{count}}',
  inheritedShort: 'Company default',
  inheritedNote: 'An empty box uses the company default.',
  preview: {
    letterHead: 'Letter head preview',
    header: 'Header',
    footer: 'Footer',
    letterHeadNote:
      'An A4 page drawn small: the header on top, the footer below. A picture shows at the width and height (px) typed; empty means its own size.',
    terms: 'Terms preview',
    termsNote:
      'Shown on an example invoice: each field name written in double curly braces is replaced by the invoice value.',
    termsUnknown:
      'Shown on an example invoice. No example value for: {{names}} (kept as written; a real invoice fills it if it has that field).',
  },
  requiredNote: '* is required',
  lockedHint: 'Locked: cannot be changed here',
  short: {
    creditLimit: 'Limit',
    income: 'Income',
    expense: 'Expense',
  },
  lines: {
    openLineOf: 'Open line {{line}}',
    pagerLabel: 'Table pages',
    pagerRange: '{{from}} to {{to}} of {{total}} rows',
    pagerPrevious: 'Previous page',
    pagerNext: 'Next page',
    pagerPage: 'Page {{page}}',
  },
  view: {
    defaults_one: '{{count}} box left empty, the company default applies.',
    defaults_other: '{{count}} boxes left empty, the company default applies.',
    edit: 'Edit',
  },
  edit: {
    discardTitle_one: 'Discard {{count}} unsaved change?',
    discardTitle_other: 'Discard {{count}} unsaved changes?',
    stay: 'Stay',
    discard: 'Discard changes',
    saved: 'Saved',
  },
  delete: {
    kind: 'Delete {{noun}} {{code}}',
    checking: 'Checking where it is used',
    usedBy: 'It cannot be deleted because it is used in:',
    openList: 'Open the filtered list',
    deactivateHint:
      'Turned off, the {{noun}} leaves the pick lists for new records; documents already made keep it.',
    cannotDeactivate: 'It cannot be deleted while records name it.',
    free: 'Deleting is permanent and cannot be undone.',
    instead: 'Turn off instead of deleting',
    remove: 'Delete',
    close: 'Close',
  },
  create: {
    again: 'Create and add another',
    keep: 'Keeps {{fields}} for the next one',
    codeAuto: 'Assigned when saved',
  },
  quick: {
    create: 'Create “{{name}}”',
  },
  inherited: {
    fromCompany: 'Company: {{value}}',
    fromGroup: {
      item: 'Item group {{name}}: {{value}}',
      customer: 'Customer group {{name}}: {{value}}',
      customerGroup: 'Parent group {{name}}: {{value}}',
      supplier: 'Supplier group {{name}}: {{value}}',
      supplierGroup: 'Parent group {{name}}: {{value}}',
      itemGroup: 'Item group {{name}}: {{value}}',
    },
  },
};
