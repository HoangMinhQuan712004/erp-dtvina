/** Sales round 6: tax industry groups (VAT Law, Article 12 clause 2) and business locations. */

export const types = {
  taxIndustryGroup: 'Tax industry group',
  businessLocation: 'Business location',
};

export const common = {
  taxIndustryGroup: 'Tax industry group',
  businessLocation: 'Business location',
};

export const catalogs = {
  taxIndustryGroup: {
    title: 'Tax industry groups',
    description:
      'The four groups of Article 12 clause 2 of the VAT Law and the tax rate of each by the day it applies from.',
    new: 'Add group',
    newTitle: 'New group',
    emptyTitle: 'No groups yet',
    emptyText: 'The four groups of the law are made when the system is installed.',
  },
  businessLocation: {
    title: 'Business locations',
    description:
      'Where the company sells from: head office, branches, shops. A sales invoice names the place of sale.',
    new: 'Add location',
    newTitle: 'New location',
    emptyTitle: 'No locations yet',
    emptyText: 'Add a location to put on sales invoices.',
    codeHint:
      'No regulation gives this code a form, so the box is free. Type the code the e-invoice system gave the location.',
  },
};

export const fields = {
  taxIndustryGroup: 'Tax industry group',
  taxKind: 'Tax',
  taxIndustryRate: 'Rate (%)',
  effectiveFrom: 'Applies from',
  province: 'Province',
  isHead: 'Is the head office',
  tcEinvoiceCode: 'E-invoice location code',
  openedOn: 'Opened on',
  closedOn: 'Closed on',
};

export const lines = {
  taxRates: 'Rates by day of effect',
};

export const options = {
  taxKind: {
    vat: 'VAT',
    pit: 'Personal income tax',
  },
};

export const groups = {
  salesSetup: 'Setup',
};

export const errors = {
  SALES_LOCATION_ONE_HEAD:
    'There is one head office. Add no second one, and do not delete, turn off or unmark the only one.',
  SALES_LOCATION_CLOSED:
    'The location {{location}} is not open on the invoice date.',
  SALES_TAX_GROUP_REQUIRED:
    '{{item}}: an invoice that does not split tax needs a tax industry group.',
  SALES_TAX_RATE_DUPLICATE:
    'This tax already has a rate applying from that day.',
};
