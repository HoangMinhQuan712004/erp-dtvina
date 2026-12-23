/** Words of the box of a group (item, customer, supplier) of a project with `fullEntry` off. */
export const messages = {
  name: 'Name',
  nameRequired: 'Type the group name',
  parent: 'Under group',
  isGroup: 'Has subgroups',
  isGroupHint: 'Turn on when this group only gathers smaller groups',
  existing: 'Existing groups',
  loadFailed: 'The groups could not be loaded.',
  newTag: 'new group',
  duplicate: 'This group already exists',
  changed_one: '{{count}} box changed',
  changed_other: '{{count}} boxes changed',
  keepNote: 'Keeps "Under group"; the cursor goes back to Name',
  save: 'Save',
  saved: '{{name}} saved',
  viewLabel: 'Show the group or the log',
  views: { form: 'Group', log: 'Log' },
  editTitle: {
    itemGroup: 'Edit item group',
    customerGroup: 'Edit customer group',
    supplierGroup: 'Edit supplier group',
  },
};
