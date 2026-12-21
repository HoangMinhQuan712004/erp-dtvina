/** The masters ERPNext and Frappe give the other catalogs to name: language, country, market segment, industry, unit category, letter head,
 * print heading, terms and conditions (the owner's order of 2026-12-01), and the print cells of the two invoices. */

export const catalogTypes = {
  language: 'Language',
  country: 'Country',
  marketSegment: 'Market segment',
  industryType: 'Industry',
  batch: 'Batch',
  uomCategory: 'Unit category',
  letterHead: 'Letter head',
  printHeading: 'Print heading',
  termsAndConditions: 'Terms and conditions',
  company: 'Company',
};

export const catalogScreens = {
  language: {
    title: 'Print languages',
    description:
      'The languages a customer, a supplier or a printed document can use.',
    new: 'Add language',
    newTitle: 'New language',
    emptyTitle: 'No languages yet',
    emptyText:
      'Add a language to choose it on customers, suppliers and invoices.',
  },
  country: {
    title: 'Countries',
    description: 'The countries of addresses, suppliers and the company.',
    new: 'Add country',
    newTitle: 'New country',
    emptyTitle: 'No countries yet',
    emptyText: 'Add a country to choose it on suppliers and the company.',
  },
  marketSegment: {
    title: 'Market segments',
    description: 'The part of the market a customer belongs to.',
    new: 'Add market segment',
    newTitle: 'New market segment',
    emptyTitle: 'No market segments yet',
    emptyText: 'Add a market segment to classify customers.',
  },
  industryType: {
    title: 'Industries',
    description: 'The line of business of a customer.',
    new: 'Add industry',
    newTitle: 'New industry',
    emptyTitle: 'No industries yet',
    emptyText: 'Add an industry to classify customers.',
  },
  batch: {
    title: 'Batch',
    description:
      'The batches of an item, made by stock receipts; each batch has one price.',
    new: 'Add batch',
    newTitle: 'New batch',
    emptyTitle: 'No batches yet',
    emptyText: 'A batch is made when an item kept by batch is received.',
  },
  uomCategory: {
    title: 'Unit categories',
    description: 'Groups of units of measure, such as length or weight.',
    new: 'Add unit category',
    newTitle: 'New unit category',
    emptyTitle: 'No unit categories yet',
    emptyText: 'Add a category to group units of measure.',
  },
  letterHead: {
    title: 'Letter heads',
    description: 'The header and footer printed on invoices: an image or HTML.',
    new: 'Add letter head',
    newTitle: 'New letter head',
    emptyTitle: 'No letter heads yet',
    emptyText:
      'Add a letter head to print the company logo and address on documents.',
  },
  printHeading: {
    title: 'Print headings',
    description: 'The title printed on a document instead of its default one.',
    new: 'Add print heading',
    newTitle: 'New print heading',
    emptyTitle: 'No print headings yet',
    emptyText: 'Add a print heading to choose it on invoices.',
  },
  termsAndConditions: {
    title: 'Terms and conditions',
    description: 'Standard terms that are filled into an invoice when chosen.',
    new: 'Add terms',
    newTitle: 'New terms and conditions',
    emptyTitle: 'No terms and conditions yet',
    emptyText: 'Add terms to choose them on invoices.',
  },
};

export const catalogFields = {
  languageName: 'Language name',
  flag: 'Flag',
  basedOn: 'Based on',
  dateFormat: 'Date format',
  timeFormat: 'Time format',
  firstDayOfTheWeek: 'First day of the week',
  countryCode: 'Country code',
  timeZones: 'Time zones',
  letterHeadFor: 'Letter head for',
  source: 'Header made from',
  footerSource: 'Footer made from',
  align: 'Header alignment',
  image: 'Header image',
  imageWidth: 'Image width',
  imageHeight: 'Image height',
  content: 'Header HTML',
  customCss: 'Header CSS',
  headerScript: 'Header script',
  footerAlign: 'Footer alignment',
  footerImage: 'Footer image',
  footerImageWidth: 'Image width',
  footerImageHeight: 'Image height',
  footer: 'Footer HTML',
  footerScript: 'Footer script',
  selling: 'Selling',
  buying: 'Buying',
  terms: 'Terms',
  copyAttachmentsToTransaction: 'Copy attachments to the invoice',
  category: 'Category',
  language: 'Language',
  marketSegment: 'Market segment',
  industry: 'Industry',
  country: 'Country',
};

export const catalogOptions = {
  dateFormat: {
    yearMonthDayDash: 'yyyy-mm-dd',
    dayMonthYearDash: 'dd-mm-yyyy',
    dayMonthYearSlash: 'dd/mm/yyyy',
    dayMonthYearDot: 'dd.mm.yyyy',
    monthDayYearSlash: 'mm/dd/yyyy',
    monthDayYearDash: 'mm-dd-yyyy',
  },
  timeFormat: {
    hoursMinutesSeconds: 'HH:mm:ss',
    hoursMinutes: 'HH:mm',
  },
  firstDayOfTheWeek: {
    sunday: 'Sunday',
    monday: 'Monday',
    tuesday: 'Tuesday',
    wednesday: 'Wednesday',
    thursday: 'Thursday',
    friday: 'Friday',
    saturday: 'Saturday',
  },
  letterHeadFor: { docType: 'Documents', report: 'Reports' },
  source: { image: 'An image', html: 'HTML' },
  footerSource: { image: 'An image', html: 'HTML' },
  align: { left: 'Left', right: 'Right', center: 'Center' },
  footerAlign: { left: 'Left', right: 'Right', center: 'Center' },
};

export const catalogGroups = {
  accountingLocale: 'Print and language',
};

export const catalogHints = {
  itemFixedAssetLocked:
    'A fixed asset is not kept in stock. To use it, set the type to Service and pick an asset category.',
  financialNoteForm:
    'Leave empty for the annual notes. Pick B09a-DN for the interim notes of a quarter.',
  fiscalYearBasis:
    'A micro enterprise files its own set. Criteria: Article 5 of Decree 80/2021/ND-CP.',
  accountOriginalTerm:
    'Months from the day of the investment or the expense to its due date. Needed only for a cash equivalent (3 months or less) and for prepaid expenses.',
  accountProvisionFor:
    'The number of the asset account this provision is made for, for example 2281. The provision follows that asset into its short-term or long-term line.',
  accountCashFlowRole:
    'Choose where the money paid through this account goes in the cash flow statement: interest paid, investing, or financing.',
  accountRestricted:
    'Cash or a deposit the company may not use freely. It moves from cash to other current assets.',
  accountLiability:
    'Preferred shares the issuer must buy back: they are a liability, not equity.',
  languageCode:
    'The language code, for example vi or en-US. It is the name of the record.',
  termsTitle: 'The title of the terms, shown when you choose them.',
};

export const formGroups = {
  formats: 'Formats',
  letterHeader: 'Header',
  letterFooter: 'Footer',
};

export const formImage = {
  none: 'No image',
  pick: 'Choose an image',
  change: 'Change image',
  remove: 'Remove',
  notImage: 'The file must be a PNG, JPEG, WebP or GIF image.',
  tooBig: 'The image is larger than 300 KB.',
};

export const errors = {
  ACCOUNTING_LANGUAGE_CODE:
    'The language code is made of letters, with an optional dash or underscore, for example vi or en-US.',
  ACCOUNTING_COUNTRY_CODE:
    'The country code must be a two-letter ISO 3166 code of a country.',
  ACCOUNTING_LETTER_HEAD_DISABLED_DEFAULT:
    'A letter head that is turned off cannot be the default.',
  ACCOUNTING_TERMS_NO_MODULE:
    'Terms in use must apply to Selling, Buying or both.',
  ACCOUNTING_TERMS_TEMPLATE:
    'The terms hold something the app cannot fill: only a field name between double braces is supported.',
  ACCOUNTING_TERMS_DISABLED: 'The terms {{name}} are turned off.',
  ACCOUNTING_TERMS_NOT_APPLICABLE:
    'The terms {{name}} do not apply to this kind of document.',
};

export const invoiceFields = {
  tcName: 'Terms and conditions',
  terms: 'Terms',
  letterHead: 'Letter head',
  groupSameItems: 'Group equal items when printing',
  selectPrintHeading: 'Print heading',
  language: 'Print language',
};

export const invoiceMessages = {
  printTitle: 'Print and terms',
};
