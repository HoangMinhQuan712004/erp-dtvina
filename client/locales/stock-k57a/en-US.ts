/** K57a: barcodes and item variants (docs/design/kho-ui-k57.md, mục 2 và 6). */

export const errors = {
  ACCOUNTING_STOCK_BARCODE_CHECK:
    'Wrong check digit: this {{type}} code must end in {{expected}}.',
  ACCOUNTING_STOCK_BARCODE_SHAPE:
    'This code does not have the form of {{type}}.',
  ACCOUNTING_STOCK_BARCODE_DUPLICATE:
    'Barcode {{barcode}} is already on another row of this item.',
  ACCOUNTING_STOCK_BARCODE_TAKEN:
    'This code is already used by the item {{item}}.',
  ACCOUNTING_STOCK_BARCODE_UOM:
    'The unit of a barcode must be the item unit or one in its conversion table.',
  ACCOUNTING_STOCK_ITEM_TEMPLATE:
    'A template with variants holds no stock; choose one of its variants.',
  ACCOUNTING_STOCK_VARIANT_ATTRIBUTES_REQUIRED:
    'A variant needs a value for each attribute of its template.',
  ACCOUNTING_STOCK_VARIANT_TEMPLATE:
    'This item is not a template with variants, or a variant cannot have variants of its own.',
  ACCOUNTING_STOCK_VARIANT_NOT_IN_TEMPLATE:
    "This attribute is not in the variant's template.",
  ACCOUNTING_STOCK_VARIANT_VALUE:
    '{{value}} is not a value of the attribute {{attribute}}.',
  ACCOUNTING_STOCK_VARIANT_RANGE:
    '{{value}} is outside the range of the attribute {{attribute}}.',
  ACCOUNTING_STOCK_VARIANT_STEP:
    '{{value}} does not fit the step of the attribute {{attribute}}.',
  ACCOUNTING_STOCK_VARIANT_SAME:
    'The variant {{item}} already has exactly these values.',
  ACCOUNTING_STOCK_VARIANT_UOM: 'A variant uses the unit of its template.',
  ACCOUNTING_STOCK_VARIANT_LOCKED:
    'The attributes cannot change while the template has variants or the variant has stock entries.',
  ACCOUNTING_STOCK_VARIANT_TOO_MANY: 'A template has at most 500 variants.',
  ACCOUNTING_STOCK_ATTRIBUTE_RANGE:
    'A numeric attribute needs a range: a start, a greater end and a step above 0.',
  ACCOUNTING_STOCK_ATTRIBUTE_VALUE_TWICE:
    'This value or abbreviation is already in the attribute.',
  ACCOUNTING_STOCK_ATTRIBUTE_USED:
    'The value {{value}} is used by an item and cannot be removed.',
  ACCOUNTING_STOCK_ATTRIBUTE_NUMERIC_LOCKED:
    'An attribute an item uses cannot change between a list and numbers.',
};

export const types = {
  itemAttribute: 'Item attribute',
};

export const common = {
  itemAttribute: 'Item attribute',
};

export const catalogs = {
  itemAttribute: {
    title: 'Item attributes',
    description:
      'Colour, size, roast: the ways the variants of an item differ.',
    new: 'Add attribute',
    newTitle: 'New attribute',
    emptyTitle: 'No attributes yet',
    emptyText:
      'Add an attribute such as Size or Colour, then attach it to a template item to make variants.',
  },
};

export const fields = {
  hasVariants: 'Has variants',
  variantOf: 'Variant of',
  variantBasedOn: 'Variants based on',
  numericValues: 'Numeric attribute',
  fromRange: 'From',
  increment: 'Step',
  toRange: 'To',
  barcode: 'Barcode',
  barcodeType: 'Code type',
  attribute: 'Attribute',
  attributeValue: 'Value',
  abbr: 'Abbreviation',
  scanMode: 'Scan mode',
  hasItemScanned: 'Scanned',
};

export const lines = {
  attributeValues: 'Values',
  barcodes: 'Barcodes',
  variantAttributes: 'Attributes of the variant',
  values: 'Values of the attribute',
};

export const options = {
  variantBasedOn: {
    itemAttribute: 'Item attribute',
  },
  barcodeType: {
    ean: 'EAN',
    upcA: 'UPC-A',
    code39: 'Code 39',
    ean13: 'EAN-13',
    ean8: 'EAN-8',
    gs1: 'GS1',
    gtin: 'GTIN',
    gtin14: 'GTIN-14',
    isbn: 'ISBN',
    isbn10: 'ISBN-10',
    isbn13: 'ISBN-13',
    issn: 'ISSN',
    jan: 'JAN',
    pzn: 'PZN',
    upc: 'UPC',
  },
};

export const formGroups = {
  variants: 'Variants',
};

export const k57 = {
  attribute: {
    facts: {
      values: 'Values',
      usedIn: 'Used in',
      usedInValue: '{{templates}} templates, {{variants}} variants',
    },
    numeric: 'Numeric attribute',
    usedBy: 'Variants using it',
    addHint:
      'The short form goes into the variant code and must be unique. A value a variant uses cannot be deleted.',
    side: {
      kind: 'Kind of value',
      numeric: 'Numeric value',
      yes: 'Yes',
      no: 'No',
      lockedNote: 'It is used in a template, so it cannot be changed.',
      usedIn: 'Used in',
      template: 'Template item',
      variants: 'Variants',
    },
  },
  receipt: {
    covered: {
      title: 'Receiving',
      label: 'Lines in full',
      value: '{{done}} of {{all}}',
    },
    scanShort: '{{count}} still short of the order.',
    scanEnough: 'Matches the order.',
  },
  barcodeLines: {
    add: 'Add barcode',
  },
  barcodes: {
    tab: 'Barcodes',
    missingTitle: '{{units}} has no barcode yet.',
    failedTitle: 'Not saved: {{count}} barcode(s) are wrong.',
    failedText: 'Fix line {{lines}} and save again.',
    blankRow: 'Scan or type a code',
    addHint:
      'With a code type the check digit is verified. Without one it is not.',
    missingText:
      'Scan the code printed on the packaging into the empty row so the storekeeper can scan this unit when receiving.',
    thisUnit: 'this unit',
  },
  camera: {
    button: 'Camera',
    title: 'Scan with the camera',
    hint: 'Hold the barcode in the frame; it is read by itself.',
    unsupported:
      'This browser cannot read barcodes with the camera. Type the code or use a scanner.',
    denied:
      'The camera could not be opened. Allow the camera for this page and try again.',
    torch: 'Flashlight',
  },
  variants: {
    parentLabel: 'Variant of',
    facts: {
      issued: 'Issued in 30 days',
      variants: 'Variants',
      variantsValue: '{{made}} of {{all}} combinations',
      stock: 'Stock of variants',
    },
    templateNote:
      'A template item holds no stock and cannot be picked on a voucher. Receive, issue and count by variant.',
    reportLink: 'Variant details report',
    makeThis: 'Make',
    issued30: 'Issued in 30 days: {{qty}}',
    templateKind: 'Template item',
    codesMore: 'and {{count}} more',
    codesNote:
      'Codes come from the numbering page; this is a preview and uses no number.',
    headCreate: 'Create variants',
    headStock: 'View stock ledger',
    reorderTitle:
      '{{code}} has {{stock}} {{unit}} left and {{out}} {{unit}} went out in 30 days:',
    reorderText:
      'about {{days}} days until it runs out; it is the fastest moving variant of this template.',
    reorderButton: 'Make a purchase request',
    side: {
      title: 'Variants',
      variantTitle: 'Attributes and template',
      has: 'Has variants',
      yes: 'Yes',
      locked: 'It has variants, so it cannot be switched off.',
      basedOn: 'Variants by',
      byAttribute: 'Attribute',
      attributes: 'Attributes',
      numeric: 'number from {{from}} to {{to}}, step {{step}}',
      values: '{{count}} values',
      templateCode: 'Template code',
      codeNote:
        'Each variant takes its code from the numbering page; it is not built from the template code.',
      attributesTitle: 'Attributes',
      fromTemplate: 'From the template',
      method: 'Valuation method',
      followTemplate: 'Change it on the template and the variants follow.',
      sameTitle: 'Variants of the same template',
      unit: 'Units',
      unitHint: 'Each unit of the item and how many stock units it equals.',
      unitBase: 'stock unit',
    },
    isVariant: 'Variant',
    manyIntro:
      'Pick the values you need; every missing combination is made. Combinations that exist are skipped.',
    numericHint: 'number, step {{step}}',
    previewNew: 'Will make {{count}} new variants',
    previewSkipped: '{{count}} existing combinations are skipped.',
    copyNote:
      'A new variant copies the template: item group, unit, valuation method, accounts. Barcodes, valuation rate and opening stock are not copied.',
    overLimit:
      '{{formula}} = {{count}} combinations, over {{max}} variants at once.',
    overLimitHint:
      'Drop some values and make them in several rounds, for example one value of the last attribute at a time.',
    parentOf: 'Variant of {{name}}',
    parentOfPlain: 'Open the template item',
    inBackground:
      'Making {{count}} variants in the background, {{made}} done. The list updates itself.',
    tab: 'Variants',
    title: 'Variants by attribute',
    count: '{{count}} variants',
    create: 'Create variants',
    createTitle: 'Make many variants',
    createMany: 'Make many variants',
    createOne: 'Make one variant',
    createOneTitle: 'Make one variant',
    pickValue: 'Pick {{name}}',
    exists: 'Variant {{code}} already has exactly these values.',
    existsStock: '{{qty}} {{unit}} in stock.',
    openExisting: 'Open {{code}}',
    createCount: 'Create {{count}} variants',
    createFailed: 'The variants could not be created. Try again.',
    tooMany: 'Room for {{room}} more variants; a template has at most 500.',
    allExist: 'Every chosen combination exists already.',
    preview: '{{fresh}} new variants will be made, {{existing}} exist already.',
    noValues: 'This attribute has no values yet.',
    limit:
      'A template has at most {{max}} variants and this one has {{made}}. Take some values off.',
    someExist: '{{count}} combinations exist already and are skipped.',
    notMade: 'Not made',
    noAttributes: 'The template has no attributes',
    noAttributesText:
      'Add attributes to the template on the Info tab and save; then variants can be made.',
    columns: {
      item: 'Variant',
      stock: 'Stock',
    },
    report: {
      avgRate: 'Average purchase price',
      export: 'Export Excel',
      footnote:
        'Issued in 30 days is the quantity that left stock in the last 30 days. Days of stock = stock divided by the issue rate. Average purchase price = stock value divided by stock quantity; a template row adds up its variants.',
      footnoteNoPrice:
        'Issued in 30 days is the quantity that left stock in the last 30 days. Days of stock = stock divided by the issue rate; a template row adds up its variants.',
      template: 'Template item',
      allTemplates: 'Every template',
      group: 'Item group',
      allGroups: 'Every group',
      warehouse: 'Warehouse',
      allWarehouses: 'Every warehouse',
      attributes: 'Attributes',
      title: 'Variant details',
      name: 'Item',
      stock: 'Stock',
      issued: 'Issued, 30 days',
      cover: 'Lasts',
      noMovement: 'None issued',
      days: '{{count}} days',
      search: 'Find a template or variant',
      empty: 'No template has variants yet.',
    },
  },
  scan: {
    bookOnConfirm: 'Worked out on confirm',
    notCalculated: 'Not worked out',
    label: 'Scan a code',
    placeholder:
      'Scan or type a barcode, item code or lot number, then press Enter',
    into: 'Scanning into',
    warehouse: 'Scanning into warehouse {{name}}',
    added: 'Added line {{line}}: {{name}}, {{qty}} {{unit}}',
    counted: 'Added {{step}} {{unit}} to line {{line}}, now {{qty}} {{unit}}',
    notFound: 'No item, lot or warehouse has the code {{code}}.',
    several: 'This code matches {{count}} things; pick one.',
    failed: 'The code could not be looked up. Try again.',
    mode: 'Scan mode',
    modeNote:
      'Scan mode: the book quantity is not loaded and each scan adds one unit.',
    source: {
      barcode: 'Barcode, {{unit}}',
      itemCode: 'Item code',
      batch: 'Lot {{batch}}',
      serial: 'Serial {{serial}}',
      warehouse: 'Warehouse',
    },
  },
};
