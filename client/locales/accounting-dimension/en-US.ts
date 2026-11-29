/** English words of B11: accounting dimensions, their filters, the cost centre allocation and the project; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_DIMENSION_DOCUMENT_TYPE:
    'A dimension cannot be made of this catalog. Choose a catalog that is not part of the books.',
  ACCOUNTING_DIMENSION_DOCUMENT_TYPE_USED:
    'This catalog is already an accounting dimension.',
  ACCOUNTING_DIMENSION_DOCUMENT_TYPE_LOCKED:
    'The catalog of a dimension cannot be changed once it is created.',
  ACCOUNTING_DIMENSION_DEFAULTS_ONE:
    'Only one row of defaults is allowed: the application has one company.',
  ACCOUNTING_DIMENSION_DEFAULT_VALUE:
    'The default value is not a record of the dimension’s catalog.',
  ACCOUNTING_DIMENSION_OFFSETTING_ACCOUNT_REQUIRED:
    'Choose the offsetting account to post the balancing entry automatically.',
  ACCOUNTING_DIMENSION_NO_FREE_SLOT:
    'All five accounting dimension places are taken, the disabled ones included: a dimension keeps its place for the entries already made.',
  ACCOUNTING_DIMENSION_SLOT_LOCKED:
    'The place of a dimension is given by the system and cannot be changed.',
  ACCOUNTING_DIMENSION_IN_USE:
    'This dimension has entries in the ledger. Disable it instead of deleting it.',
  ACCOUNTING_DIMENSION_FORBIDDEN:
    'You are not allowed to change accounting dimensions.',
  ACCOUNTING_DIMENSION_VALUE_UNKNOWN:
    'This value is not a record of the dimension.',
  ACCOUNTING_DIMENSION_FILTER_DIMENSION:
    'Choose Cost center, Project or an accounting dimension.',
  ACCOUNTING_DIMENSION_FILTER_ACCOUNT_USED:
    'This account is already in another filter of the same dimension.',
  ACCOUNTING_DIMENSION_REQUIRED_PL:
    'An income or expense entry needs a value for this dimension.',
  ACCOUNTING_DIMENSION_REQUIRED_BS:
    'An asset, liability or equity entry needs a value for this dimension.',
  ACCOUNTING_DIMENSION_MANDATORY_ACCOUNT:
    'A filter makes this dimension mandatory for this account. Fill it in.',
  ACCOUNTING_DIMENSION_VALUE_NOT_ALLOWED:
    'A filter does not allow this value of the dimension for this account.',
  ACCOUNTING_CCA_PERCENTAGE: 'Each percentage must be above 0 and at most 100.',
  ACCOUNTING_CCA_PERCENTAGE_TOTAL:
    'The percentages must add up to exactly 100.',
  ACCOUNTING_CCA_VALID_FROM:
    'Valid from must be after the last entry of the main cost centre.',
  ACCOUNTING_CCA_DUPLICATE:
    'Another approved allocation has the same main cost centre and the same start date.',
  ACCOUNTING_CCA_COST_CENTER_GROUP:
    'A group cannot be allocated. Choose a cost centre that posts.',
  ACCOUNTING_CCA_COST_CENTER_DISABLED: 'This cost centre is disabled.',
  ACCOUNTING_CCA_MAIN_IN_CHILDREN:
    'The main cost centre cannot be one of the cost centres it is split into.',
  ACCOUNTING_CCA_MAIN_IS_CHILD:
    'This cost centre is already a part of another approved allocation.',
  ACCOUNTING_CCA_CHILD_IS_MAIN:
    'A cost centre in the list is the main cost centre of another approved allocation.',
  ACCOUNTING_CCA_FORBIDDEN:
    'You are not allowed to change cost centre allocations.',
  ACCOUNTING_PROJECT_DATES:
    'The expected end date cannot be before the expected start date.',
};

export const catalogTypes = {
  project: 'Project',
  accountingDimension: 'Accounting dimension',
  accountingDimensionFilter: 'Accounting dimension filter',
};
export const catalogFields = {
  status: 'Status',
  expectedStartDate: 'Expected start date',
  expectedEndDate: 'Expected end date',
  notes: 'Notes',
  slot: 'Place',
  accountingDimension: 'Dimension',
  fieldname: 'Field',
  allowOrRestrict: 'Allow or restrict',
  applyRestrictionOnValues: 'Apply to the values below',
  defaultDimension: 'Default value',
  mandatoryForBs: 'Mandatory for balance sheet accounts',
  mandatoryForPl: 'Mandatory for income and expense accounts',
  automaticallyPostBalancingAccountingEntry:
    'Post the balancing entry automatically',
  offsettingAccount: 'Offsetting account',
  filterAccount: 'Account',
  isMandatory: 'Mandatory',
  dimensionValue: 'Value',
};
export const catalogLines = {
  dimensionDefaults: 'Defaults',
  dimensionFilterAccounts: 'Accounts the filter applies to',
  dimensionFilterValues: 'Values',
};
export const catalogOptions = {
  status: {
    open: 'Open',
    onHold: 'On hold',
    completed: 'Completed',
    cancelled: 'Cancelled',
  },
  allowOrRestrict: { allow: 'Allow only', restrict: 'Restrict' },
};

export const dimension = {
  source: {
    placeholder: 'Choose a catalog',
    none: 'No catalog to choose',
    loading: 'Loading',
    valuePlaceholder: 'Choose a value',
    needDimension: 'Choose the dimension first',
  },
  fold: {
    title: 'Accounting dimensions',
    none: 'None chosen',
    fromHead: 'As in head',
  },
  fields: {
    dimension1: 'Dimension 1',
    dimension2: 'Dimension 2',
    dimension3: 'Dimension 3',
    dimension4: 'Dimension 4',
    dimension5: 'Dimension 5',
    project: 'Project',
  },
};

export const costCenterAllocation = {
  title: 'Cost center allocation',
  fields: {
    mainCostCenter: 'Main cost center',
    validFrom: 'Valid from',
    costCenter: 'Cost center',
    percentage: 'Percentage',
  },
  screen: {
    createFailed: 'The allocation was not saved.',
    created: 'Allocation {{number}} saved.',
    save: 'Save',
    saveApprove: 'Save and approve',
    infoTab: 'Details',
    cancelNote: 'Once cancelled, vouchers made later are no longer split by this allocation; entries already posted do not change.',
    later: 'Allocation {{allocation}} starts on {{from}} for the same main cost centre, so this one applies only up to the day before.',
    totalOk: 'Total {{total}}%',
    totalOff: 'Total {{total}}%, off by {{rest}}%. The total must be 100%.',
    totalHint: 'The lines must add up to 100%.',
    new: 'Add allocation',
    newTitle: 'New cost centre allocation',
  },
  lines: { allocationPercentages: 'Allocation' },
};

/** `catalogs.<key>`: the texts of the three catalog screens. */
export const catalogScreens = {
  project: {
    title: 'Projects',
    description:
      'Projects to put on vouchers and to read profit and loss by project.',
    new: 'Add project',
    newTitle: 'New project',
    emptyTitle: 'No projects yet',
    emptyText: 'Add a project to put on invoices, payment entries and journal entries.',
  },
  accountingDimension: {
    title: 'Accounting dimensions',
    description:
      'A dimension beyond the account and the cost centre (department, region, sales channel…) written on vouchers and used to filter reports. At most 5.',
    new: 'Add dimension',
    newTitle: 'New accounting dimension',
    emptyTitle: 'No accounting dimensions yet',
    emptyText: 'Add the first dimension, then turn accounting dimensions on in Accounts Settings.',
  },
  accountingDimensionFilter: {
    title: 'Accounting dimension filters',
    description:
      'Limit the values of a dimension by account: allow or restrict some values, or make the dimension mandatory.',
    new: 'Add filter',
    newTitle: 'New dimension filter',
    emptyTitle: 'No dimension filters yet',
    emptyText: 'Add a filter to limit the values of a dimension on certain accounts.',
  },
};

export const catalogGroups = { accountingDimensions: 'Accounting dimensions' };
