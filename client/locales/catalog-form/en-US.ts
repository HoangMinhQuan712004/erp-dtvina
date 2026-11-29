export const messages = {
  groups: {
    notes: 'Notes',
    hold: 'Hold on transactions',
    international: 'International numbers',
  },
  foldNone: 'None',
  foldRows: '{{count}} rows',
  foldOthers: '+{{count}}',
  inheritedShort: 'Company default',
  inheritedNote: 'An empty box uses the company default.',
  requiredNote: '* is required',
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
    usedBy: 'Used in {{places}}, so it cannot be deleted.',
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
