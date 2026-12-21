import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
  type DocumentTypeDefinition,
  type PickValue,
} from '../documents/registry.js';
import { namedByName, type DocumentNaming } from '../documents/naming.js';
import type { DocumentTone } from '../documents/tone.js';
import { BARCODE_TYPES } from './barcode-types.js';

/**
 * The catalogs of the Sales and Stock modules (docs/design/catalogs.md). Their tables are
 * `database/main/migrations/202611251000_create_catalogs.ts`; a change to a field here needs a new migration.
 */

/** Each subsystem's tone, the one its module takes on the rail (docs/design/visual-language.md). */
export const CATALOG_SUBSYSTEM_TONES: Readonly<
  Record<'stock' | 'sales', DocumentTone>
> = { stock: 'teal', sales: 'orange' };

export const field = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `catalogs.fields.${name}`,
});

/** Every catalog has a required name, which searches, filters and labels its records. */
export const nameField = field('name', {
  type: 'string',
  required: true,
  searchable: true,
  filterable: true,
});

/** A field naming a record of another catalog; the list filters on it. Its label is `catalogs.fields.<key>`, the
 * field's own key (`defaultPriceList`), which defaults to the catalog's key when the two are the same. */
export const link = (
  catalog: string,
  options: {
    readonly required?: boolean;
    readonly key?: string;
    readonly treeNodes?: 'leaf' | 'any';
    /** What the field's picker narrows the catalog to (ERPNext's `set_query`); see `DocumentFieldDefinition.pickWhere`. */
    readonly pickWhere?: Readonly<Record<string, PickValue>>;
    readonly pickWhereAny?: readonly Readonly<Record<string, PickValue>>[];
    /** The catalog is registered after this type; see `DocumentFieldDefinition.late`. */
    readonly late?: boolean;
  } = {},
): DocumentFieldDefinition =>
  field(options.key ?? catalog, {
    type: 'catalog',
    catalog,
    filterable: true,
    ...(options.required === undefined ? {} : { required: options.required }),
    ...(options.treeNodes ? { treeNodes: options.treeNodes } : {}),
    ...(options.pickWhere ? { pickWhere: options.pickWhere } : {}),
    ...(options.pickWhereAny ? { pickWhereAny: options.pickWhereAny } : {}),
    ...(options.late ? { late: true } : {}),
  });

export const choice = (
  key: string,
  values: readonly string[],
  options: { readonly default?: string; readonly required?: boolean } = {},
): DocumentFieldDefinition =>
  field(key, {
    type: 'choice',
    options: values.map((value) => ({
      value,
      title: `catalogs.options.${key}.${value}`,
    })),
    required: true,
    filterable: true,
    ...options,
  });

/**
 * The fields of a tree catalog (ERPNext's NestedSet doctypes: `is_group` and `parent_<doctype>`), and its declaration. The
 * parent field is the catalog's own `parent<Key>` and names the catalog itself; `lft`, `rgt` and `oldParent` are the
 * table's, never fields (`server/documents/tree.ts`). The parent field comes first, as on ERPNext's form.
 */
export const treeOf = (
  key: string,
  options: {
    readonly blockGroupWhenUsed?: boolean;
    readonly multiRoot?: boolean;
    readonly numberField?: string;
    readonly listFields?: readonly string[];
  } = {},
): Pick<DocumentTypeDefinition, 'tree'> & {
  readonly fields: DocumentTypeDefinition['fields'];
} => {
  const parentField = `parent${key.charAt(0).toUpperCase()}${key.slice(1)}`;
  return {
    fields: {
      [parentField]: field(parentField, {
        type: 'catalog',
        catalog: key,
        filterable: true,
      }),
      isGroup: field('isGroup', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
    },
    tree: { parentField, groupField: 'isGroup', ...options },
  };
};

/**
 * The child table "Party Account" of a customer, customer group, supplier or supplier group (party_account.json; stage 1 has
 * one company, so `company` is a fixed value and not a column, and the table holds at most one row: `validate_party_account_rows`,
 * accounts/party.py 695 to 737). The pickers filter as customer.js 79 to 100, customer_group.js 15 to 35, supplier.js 19 to 41
 * and supplier_group.js 15 to 35 do: ledger accounts of the party's own account type, the advance account on the other side
 * of the balance sheet.
 */
export const partyAccountLines = (
  collection: string,
  party: 'receivable' | 'payable',
): NonNullable<DocumentTypeDefinition['lines']> => [
  {
    key: 'accounts',
    collection,
    title: 'catalogs.lines.accounts',
    fields: {
      account: link('account', {
        key: 'account',
        pickWhere: {
          accountType: party,
          rootType: party === 'receivable' ? 'asset' : 'liability',
        },
      }),
      advanceAccount: link('account', {
        key: 'advanceAccount',
        pickWhere: {
          accountType: party,
          rootType: party === 'receivable' ? 'liability' : 'asset',
        },
      }),
    },
  },
];

/** The child table "Customer Credit Limit" of a customer or customer group (customer_credit_limit.json; 0 is no limit). */
export const creditLimitLines = (
  collection: string,
): NonNullable<DocumentTypeDefinition['lines']> => [
  {
    key: 'creditLimits',
    collection,
    title: 'catalogs.lines.creditLimits',
    fields: {
      creditLimit: field('creditLimit', {
        type: 'decimal',
        min: 0,
        digits: [18, 2],
      }),
      overdueBillingThreshold: field('overdueBillingThreshold', {
        type: 'decimal',
        min: 0,
        digits: [18, 2],
      }),
      // Bán hàng dot 0 (docs/design/ban-hang-fields/dot-0-nen.md 5): `bypass_credit_limit_check` is on the customer's own rows only.
      ...(collection === 'customerCreditLimits'
        ? {
            bypassCreditLimitCheck: field('bypassCreditLimitCheck', {
              type: 'boolean',
              default: false,
            }),
          }
        : {}),
    },
  },
];

/**
 * The child table "Item Default" of an item or an item group (item_default.json; stage 1 has one company, so `company` is a fixed
 * value and the table holds at most one row: `validate_item_defaults`, item.py 1891 to 1895). Only the columns the books need are
 * made; the warehouse, stock and asset columns come with their phases. The two catalogs a row names that are registered after the
 * item (`priceList`, whose rows name items, and `supplier`) are `late` links. The pickers follow item.js 638 to 739: the income and
 * expense accounts are any Profit and Loss account or one of a few account types, the discount account is Profit and Loss, the
 * cost centres are ledger ones (a tree names leaves only).
 */
export const itemDefaultLines = (
  key: string,
  collection: string,
): NonNullable<DocumentTypeDefinition['lines']> => [
  {
    key,
    collection,
    title: `catalogs.lines.${key}`,
    fields: {
      defaultPriceList: link('priceList', {
        key: 'defaultPriceList',
        late: true,
      }),
      defaultDiscountAccount: link('account', {
        key: 'defaultDiscountAccount',
        pickWhere: { reportType: 'profitAndLoss' },
      }),
      buyingCostCenter: link('costCenter', { key: 'buyingCostCenter' }),
      defaultSupplier: link('supplier', { key: 'defaultSupplier', late: true }),
      expenseAccount: link('account', {
        key: 'expenseAccount',
        pickWhereAny: [
          { reportType: 'profitAndLoss' },
          {
            accountType: [
              'expenseAccount',
              'fixedAsset',
              'temporary',
              'assetReceivedButNotBilled',
              'capitalWorkInProgress',
            ],
          },
        ],
      }),
      sellingCostCenter: link('costCenter', { key: 'sellingCostCenter' }),
      incomeAccount: link('account', {
        key: 'incomeAccount',
        pickWhereAny: [
          { reportType: 'profitAndLoss' },
          { accountType: ['incomeAccount', 'temporary'] },
        ],
      }),
      // item_default.json (B19): the holding accounts a deferred row of an invoice books to (3387, 242), balance sheet accounts.
      deferredRevenueAccount: link('account', {
        key: 'deferredRevenueAccount',
        pickWhere: { reportType: 'balanceSheet' },
      }),
      deferredExpenseAccount: link('account', {
        key: 'deferredExpenseAccount',
        pickWhere: { reportType: 'balanceSheet' },
      }),
      // item_default.json `default_inventory_account` (K1a): the stock account of an item kept in stock; only a stock account is picked.
      defaultInventoryAccount: link('account', {
        key: 'defaultInventoryAccount',
        pickWhere: { accountType: 'stock' },
      }),
    },
  },
];

/** The child table "Item Tax" of an item or an item group (item_tax.json; `tax_category` is stage 2). */
export const itemTaxLines = (
  collection: string,
  title: string,
): NonNullable<DocumentTypeDefinition['lines']> => [
  {
    key: 'taxes',
    collection,
    title,
    fields: {
      itemTaxTemplate: link('itemTaxTemplate', { required: true }),
      validFrom: field('validFrom', { type: 'date' }),
      maximumNetRate: field('maximumNetRate', {
        type: 'decimal',
        min: 0,
        digits: [18, 2],
      }),
      minimumNetRate: field('minimumNetRate', {
        type: 'decimal',
        min: 0,
        digits: [18, 2],
      }),
    },
  },
];

/**
 * The catalogs whose ERPNext doctype has no `disabled` or `enabled` box, so none can be turned off (the owner's order of 2026-11-30, G46
 * of the audit: "chỉ danh mục nào ERPNext có ô tắt mới có"). Each has no such field in its `.json`; Tax Rule is the one the audit named
 * (`tax_rule.json`, and `tax_rule.py:89-141` compares a rule with every other). The rest have one: account, cost centre, fiscal year,
 * accounting period, mode of payment (`enabled`), bank account, the three tax templates, tax category, accounting dimension and its
 * filter, unit (`enabled`), warehouse, item, price list (`enabled`), customer, supplier, currency (`enabled`), financial report template.
 */
export const NO_DISABLE_FLAG: ReadonlySet<string> = new Set([
  'paymentTerm',
  'paymentTermsTemplate',
  'bank',
  'bankAccountType',
  'bankAccountSubtype',
  'itemGroup',
  'territory',
  'customerGroup',
  'supplierGroup',
  'taxRule',
  'subscriptionPlan',
  'journalEntryTemplate',
  'bankTransactionRule',
  'assetCategory',
  'maintenanceTeam',
  'assetMaintenance',
  'location',
  'assetShiftFactor',
  'financeBook',
  'accountCategory',
  'currencyExchange',
  'dunningType',
  'country',
  'marketSegment',
  'industryType',
  'uomCategory',
  'printHeading',
]);

const ITEM_PRICE_GROUP = {
  key: 'price',
  title: 'manufacturing.groups.price',
  highRisk: true,
  fields: ['standardPrice', 'valuationRate'],
} as const;

export const catalog = (
  key: string,
  collection: string,
  subsystem: string,
  /** The series prefix, or `null` for a catalog ERPNext names by its own field (`autoname: field:…`): the name is the code. */
  prefix: string | null,
  fields: DocumentTypeDefinition['fields'] = {},
  lines?: DocumentTypeDefinition['lines'],
  tree?: ReturnType<typeof treeOf>,
  /** How the record is named when it is not the plain name: an account (`number - name`), a customer (a setting). */
  naming?: DocumentNaming,
): DocumentTypeDefinition => ({
  key,
  collection,
  kind: 'catalog',
  title: `catalogs.types.${key}`,
  subsystem,
  ...(NO_DISABLE_FLAG.has(key) ? { canDisable: false } : {}),
  // A short Vietnamese prefix: the framework default `<KEY>{#####}` gives codes like CUSTOMERGROUP00001.
  ...(prefix === null
    ? { naming: naming ?? namedByName }
    : {
        numbering: { pattern: `${prefix}{#####}` },
        ...(naming ? { naming } : {}),
      }),
  fields: { name: nameField, ...tree?.fields, ...fields },
  ...(tree ? { tree: tree.tree } : {}),
  ...(lines ? { lines } : {}),
});

/**
 * The masters ERPNext and Frappe give the other catalogs to name (docs/design/catalogs.md, "Danh mục dùng chung"; the owner's order of
 * 2026-12-01: every catalog ERPNext has). Each is named by its own field (`autoname: field:…`), so the name is the record's code. They name
 * no other catalog but themselves, so they are registered first.
 */

/** The biggest letter head image kept in the row, as the data URL's characters (the company logo's limit). */
export const LETTER_HEAD_IMAGE_MAX = 420_000;

/** language.json date, time and number formats and the first day of the week; the values are tokens because the stored text has dots. */
export const LANGUAGE_DATE_FORMATS = [
  'yearMonthDayDash',
  'dayMonthYearDash',
  'dayMonthYearSlash',
  'dayMonthYearDot',
  'monthDayYearSlash',
  'monthDayYearDash',
] as const;
export const LANGUAGE_TIME_FORMATS = [
  'hoursMinutesSeconds',
  'hoursMinutes',
] as const;
export const LANGUAGE_WEEK_DAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;
/** The ten of language.json `number_format` (the same tokens as the System Settings' number format). */
export const LANGUAGE_NUMBER_FORMATS = [
  'commaDot2',
  'dotComma2',
  'spaceDot2',
  'spaceComma2',
  'apostropheDot2',
  'commaSpaceDot2',
  'indian',
  'commaDot3',
  'dot0',
  'comma0',
] as const;

const optionalChoice = (
  key: string,
  values: readonly string[],
  fallback?: string,
) =>
  choice(key, values, {
    required: false,
    ...(fallback ? { default: fallback } : {}),
  });

/** `title_field` of the doctype (language.json: `language_name`): a link to the record shows this field's value. */
const withTitleField = (
  titleField: string,
  type: DocumentTypeDefinition,
): DocumentTypeDefinition => ({ ...type, titleField });

const MASTER_TYPES: readonly DocumentTypeDefinition[] = [
  // language.json: the name is the code (`autoname: field:language_code`); `enabled` is the record's `active`.
  withTitleField(
    'languageName',
    catalog('language', 'languages', 'accounting', null, {
      languageName: field('languageName', {
        type: 'string',
        required: true,
        maxLength: 140,
        searchable: true,
      }),
      flag: field('flag', { type: 'string', maxLength: 140 }),
      // `based_on` names another language by its code; a catalog names itself only through a tree's parent, so it is the code as text.
      basedOn: field('basedOn', { type: 'string', maxLength: 64 }),
      dateFormat: optionalChoice('dateFormat', LANGUAGE_DATE_FORMATS),
      timeFormat: optionalChoice('timeFormat', LANGUAGE_TIME_FORMATS),
      numberFormat: optionalChoice('numberFormat', LANGUAGE_NUMBER_FORMATS),
      firstDayOfTheWeek: optionalChoice(
        'firstDayOfTheWeek',
        LANGUAGE_WEEK_DAYS,
      ),
    }),
  ),
  // country.json: the name is the country's name; `code` (ISO 3166 alpha-2) is required and checked (country.py:validate).
  catalog('country', 'countries', 'accounting', null, {
    countryCode: field('countryCode', {
      type: 'string',
      required: true,
      maxLength: 2,
      searchable: true,
      filterable: true,
    }),
    dateFormat: field('dateFormat', { type: 'string', maxLength: 140 }),
    // country.json: `HH:mm:ss` when left empty (the seed and the migration's column default give it).
    timeFormat: field('timeFormat', { type: 'string', maxLength: 140 }),
    timeZones: field('timeZones', { type: 'text', maxLength: 5000 }),
  }),
  // market_segment.json, industry_type.json, uom_category.json: a name and nothing else.
  catalog('marketSegment', 'marketSegments', 'sales', null),
  catalog('industryType', 'industryTypes', 'sales', null),
  catalog('uomCategory', 'uomCategories', 'stock', null),
  // letter_head.json. `disabled` is the record's `active`; `standard` and `module` (a developer's way to ship a letter head with an app)
  // are not made.
  catalog('letterHead', 'letterHeads', 'accounting', null, {
    letterHeadFor: choice('letterHeadFor', ['docType', 'report'], {
      default: 'docType',
    }),
    source: choice('source', ['image', 'html'], { default: 'image' }),
    footerSource: choice('footerSource', ['image', 'html'], {
      default: 'image',
    }),
    isDefault: field('isDefault', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    align: choice('align', ['left', 'right', 'center'], { default: 'left' }),
    image: field('image', { type: 'text', maxLength: LETTER_HEAD_IMAGE_MAX }),
    imageHeight: field('imageHeight', {
      type: 'decimal',
      min: 0,
      digits: [12, 2],
    }),
    imageWidth: field('imageWidth', {
      type: 'decimal',
      min: 0,
      digits: [12, 2],
    }),
    footerAlign: choice('footerAlign', ['left', 'right', 'center'], {
      default: 'left',
    }),
    footerImage: field('footerImage', {
      type: 'text',
      maxLength: LETTER_HEAD_IMAGE_MAX,
    }),
    footerImageHeight: field('footerImageHeight', {
      type: 'decimal',
      min: 0,
      digits: [12, 2],
    }),
    footerImageWidth: field('footerImageWidth', {
      type: 'decimal',
      min: 0,
      digits: [12, 2],
    }),
    content: field('content', { type: 'text', maxLength: 600_000 }),
    customCss: field('customCss', { type: 'text', maxLength: 100_000 }),
    footer: field('footer', { type: 'text', maxLength: 600_000 }),
    headerScript: field('headerScript', { type: 'text', maxLength: 100_000 }),
    footerScript: field('footerScript', { type: 'text', maxLength: 100_000 }),
  }),
  // print_heading.json.
  catalog('printHeading', 'printHeadings', 'accounting', null, {
    description: field('description', { type: 'text', maxLength: 5000 }),
  }),
  // terms_and_conditions.json: `disabled` is the record's `active`; HR is not a module of the app, so only `selling` and `buying`.
  catalog('termsAndConditions', 'termsAndConditions', 'accounting', null, {
    terms: field('terms', { type: 'text', maxLength: 100_000 }),
    selling: field('selling', {
      type: 'boolean',
      default: true,
      filterable: true,
    }),
    buying: field('buying', {
      type: 'boolean',
      default: true,
      filterable: true,
    }),
    copyAttachmentsToTransaction: field('copyAttachmentsToTransaction', {
      type: 'boolean',
      default: false,
    }),
  }),
];

/** In dependency order: a catalog comes after every catalog its fields name. */
export const CATALOG_TYPES: readonly DocumentType[] = [
  ...MASTER_TYPES,
  catalog('uom', 'uoms', 'stock', null, {
    // A unit that counts whole things only (cái, hộp): a quantity in it must be a whole number once orders exist.
    wholeNumber: field('wholeNumber', { type: 'boolean', default: false }),
    // uom.json `symbol`, `common_code` (CEFACT code) and `description`; `enabled` is the catalog's own `active`.
    symbol: field('symbol', { type: 'string', maxLength: 140 }),
    commonCode: field('commonCode', { type: 'string', maxLength: 140 }),
    description: field('description', { type: 'text', maxLength: 5000 }),
    // uom.json `category`: the group of units (length, mass...). Nothing in ERPNext reads it besides the link.
    category: link('uomCategory', { key: 'category' }),
  }),
  catalog(
    'itemGroup',
    'itemGroups',
    'stock',
    null,
    {},
    [
      ...itemDefaultLines('itemGroupDefaults', 'itemGroupDefaultRows'),
      ...itemTaxLines('itemGroupTaxRows', 'catalogs.lines.itemGroupTaxes'),
    ],
    treeOf('itemGroup'),
  ),
  // warehouse.json: a tree (`parent_warehouse`, `is_group`), "Tất cả kho" at the root. A warehouse an item names as its default cannot become a
  // group (warehouse.py 159, `Item Default`); stage 1 has no stock ledger or bin, the other two uses that block it.
  catalog(
    'warehouse',
    'warehouses',
    'stock',
    null,
    {
      // warehouse.json 132 to 195 (G33): the contact (`email_id`, `phone_no`, `mobile_no`) and the address by line (`address_line_1`,
      // `address_line_2`, `city`, `state`, `pin`), all Data of 140 characters at most, none required.
      // warehouse.json `account` (K1a): the stock account of this warehouse; only a stock account is picked.
      account: link('account', {
        key: 'account',
        pickWhere: { accountType: 'stock' },
      }),
      // The kind of warehouse by name (`warehouseTypes`); the transit kind is the one the stock code knows.
      warehouseType: field('warehouseType', { type: 'string', maxLength: 140 }),
      // warehouse.json `default_in_transit_warehouse`: where a transfer out of this warehouse waits (a leaf the transfer code reads first).
      // Another warehouse by id; the catalog cannot link to itself outside its tree, so the warehouse's side column picks it.
      defaultInTransitWarehouse: field('defaultInTransitWarehouse', {
        type: 'string',
        maxLength: 64,
      }),
      emailId: field('emailId', { type: 'string', maxLength: 140 }),
      phoneNo: field('phoneNo', { type: 'string', maxLength: 140 }),
      mobileNo: field('mobileNo', { type: 'string', maxLength: 140 }),
      addressLine1: field('addressLine1', { type: 'string', maxLength: 140 }),
      addressLine2: field('addressLine2', { type: 'string', maxLength: 140 }),
      city: field('city', { type: 'string', maxLength: 140 }),
      state: field('state', { type: 'string', maxLength: 140 }),
      pin: field('pin', { type: 'string', maxLength: 140 }),
    },
    undefined,
    treeOf('warehouse', { blockGroupWhenUsed: true }),
  ),
  catalog(
    'territory',
    'territories',
    'sales',
    null,
    {},
    undefined,
    treeOf('territory'),
  ),
  // Bán hàng đợt 6 (docs/design/ban-hang-fields/dot-6-nganh-thue-dia-diem.md). The four groups of Điều 12 khoản 2 Luật GTGT and the rate of
  // each by the day it applies from (the table `rates`, `server/sales/tax-industry.ts`). Not an ERPNext doctype: the law is Vietnamese.
  // The code is `G1`..`G4` for the four of the law (the seed), `G{#####}` for one a person adds.
  catalog(
    'taxIndustryGroup',
    'taxIndustryGroups',
    'sales',
    'G',
    { description: field('description', { type: 'text', maxLength: 5000 }) },
    [
      {
        key: 'rates',
        collection: 'taxIndustryRates',
        title: 'catalogs.lines.taxRates',
        fields: {
          kind: choice('taxKind', ['vat', 'pit'], { default: 'vat' }),
          rate: field('taxIndustryRate', {
            type: 'decimal',
            digits: [7, 4],
            min: 0,
            max: 100,
            required: true,
          }),
          effectiveFrom: field('effectiveFrom', {
            type: 'date',
            required: true,
          }),
        },
      },
    ],
  ),
  // The places a sale is made from (`salesInvoices.businessLocation`). One is the head office; `tcEinvoiceCode` is the code of the place
  // on the e-invoice, which no article of NĐ254/2026 gives a form to, so it is free text (docs/design/ban-hang-fields/dot-6, 1.3).
  catalog('businessLocation', 'businessLocations', 'sales', 'DD', {
    address: field('address', { type: 'text', maxLength: 1000 }),
    province: link('territory', { key: 'province' }),
    isHead: field('isHead', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    tcEinvoiceCode: field('tcEinvoiceCode', { type: 'string', maxLength: 20 }),
    openedOn: field('openedOn', { type: 'date' }),
    closedOn: field('closedOn', { type: 'date' }),
  }),
  // K57c (quality_inspection_parameter_group.json, quality_inspection_parameter.json, quality_inspection_template.json): the parameters
  // an inspection reads and the template that lists them for an item. Each is named by its own name (`autoname: field:…`). Closed with
  // the `qualityInspection` switch. The item names a template, so they come before the item.
  catalog('qualityInspectionParameterGroup', 'qualityInspectionParameterGroups', 'stock', null),
  catalog('qualityInspectionParameter', 'qualityInspectionParameters', 'stock', null, {
    description: field('description', { type: 'text' }),
    parameterGroup: link('qualityInspectionParameterGroup', { key: 'parameterGroup' }),
  }),
  catalog(
    'qualityInspectionTemplate',
    'qualityInspectionTemplates',
    'stock',
    null,
    {},
    [
      {
        key: 'parameters',
        collection: 'qualityInspectionTemplateParameters',
        title: 'catalogs.lines.templateParameters',
        fields: {
          specification: link('qualityInspectionParameter', { key: 'specification', required: true }),
          value: field('value', { type: 'string', maxLength: 140 }),
          numeric: field('numeric', { type: 'boolean', default: true }),
          formulaBasedCriteria: field('formulaBasedCriteria', { type: 'boolean', default: false }),
          minValue: field('minValue', { type: 'decimal', digits: [21, 9] }),
          maxValue: field('maxValue', { type: 'decimal', digits: [21, 9] }),
          acceptanceFormula: field('acceptanceFormula', { type: 'text' }),
        },
      },
    ],
  ),
  // K57a (item_attribute.json): a property an item template varies by, a list of values with their abbreviations or a numeric range.
  // Named by its own name (`autoname: field:attribute_name`); the rules are `itemAttributeRules` (server/stock/variants.ts).
  catalog(
    'itemAttribute',
    'itemAttributes',
    'stock',
    null,
    {
      numericValues: field('numericValues', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      fromRange: field('fromRange', {
        type: 'decimal',
        digits: [21, 9],
      }),
      increment: field('increment', {
        type: 'decimal',
        digits: [21, 9],
      }),
      toRange: field('toRange', {
        type: 'decimal',
        digits: [21, 9],
      }),
    },
    [
      {
        key: 'values',
        collection: 'itemAttributeValues',
        title: 'catalogs.lines.attributeValues',
        fields: {
          attributeValue: field('attributeValue', {
            type: 'string',
            required: true,
            maxLength: 140,
          }),
          abbr: field('abbr', {
            type: 'string',
            required: true,
            maxLength: 140,
          }),
        },
      },
    ],
  ),
  catalog(
    'item',
    'items',
    'stock',
    'MH',
    {
      itemGroup: link('itemGroup', { required: true }),
      // Bán hàng đợt 6: the group a sale of this item is taxed by on an invoice that does not split tax; the invoice line may change it.
      taxIndustryGroup: link('taxIndustryGroup', { key: 'taxIndustryGroup' }),
      uom: link('uom', { required: true }),
      itemType: choice('itemType', ['goods', 'service'], { default: 'goods' }),
      // MH0a (item.json `purchase_uom`): the unit a purchase is written in; empty is the stock unit.
      purchaseUom: link('uom', { key: 'purchaseUom' }),
      standardPrice: field('standardPrice', {
        type: 'decimal',
        min: 0,
        digits: [18, 2],
      }),
      // item.js: the default warehouse is a warehouse that holds stock, never a group.
      defaultWarehouse: link('warehouse', {
        key: 'defaultWarehouse',
        pickWhere: { isGroup: false },
      }),
      description: field('description', { type: 'text' }),
      note: field('note', { type: 'text' }),
      // item.json (K1a): whether the item is kept in stock, the way its cost is valued, the valuation rate it opens with, the day it
      // is no longer used, and whether its stock may go below zero. `isStockItem` starts as `itemType = 'goods'`.
      isStockItem: field('isStockItem', {
        type: 'boolean',
        default: true,
        filterable: true,
      }),
      // A name such as "Moving Average" is no identifier a choice field takes, so it is text; `checkStockItem` holds it to the regime's list.
      // Owner 2026-12-20: an item has no method of its own; only an older item with ledger rows keeps one. A copy or a variant of
      // such an item must not carry it (`checkStockItem` would refuse it), so the field is `no_copy`.
      valuationMethod: field('valuationMethod', {
        type: 'string',
        maxLength: 64,
        noCopy: true,
      }),
      valuationRate: field('valuationRate', {
        type: 'decimal',
        min: 0,
        digits: [21, 9],
      }),
      endOfLife: field('endOfLife', { type: 'date' }),
      allowNegativeStock: field('allowNegativeStock', {
        type: 'boolean',
        default: false,
      }),
      // K1c (item.json `has_batch_no`): the item is kept by batch; Specific Identification needs it, and it cannot change once the ledger has rows.
      hasBatchNo: field('hasBatchNo', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      // K57b (item.json `has_serial_no`, `warranty_period`): every unit of the item has a number. `hasSerialNo` cannot
      // change once the ledger has rows (stock/item-rules.ts). Hidden while `serialNumbers` is off.
      hasSerialNo: field('hasSerialNo', { type: 'boolean', default: false, filterable: true }),
      warrantyPeriod: field('warrantyPeriod', { type: 'integer', min: 0 }),
      // K57b (item.json `create_new_batch`, `has_expiry_date`, `shelf_life_in_days`): hidden while `batchExpiry` is off.
      createNewBatch: field('createNewBatch', { type: 'boolean', default: false }),
      hasExpiryDate: field('hasExpiryDate', { type: 'boolean', default: false, filterable: true }),
      shelfLifeInDays: field('shelfLifeInDays', { type: 'integer', min: 0 }),
      // K57c (item.json `inspection_required_before_purchase`, `inspection_required_before_delivery`, `quality_inspection_template`): hidden
      // while `qualityInspection` is off.
      inspectionRequiredBeforePurchase: field('inspectionRequiredBeforePurchase', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      inspectionRequiredBeforeDelivery: field('inspectionRequiredBeforeDelivery', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      qualityInspectionTemplate: link('qualityInspectionTemplate', { key: 'qualityInspectionTemplate' }),
      // item.json `is_purchase_item` and `is_sales_item` (both start on). `is_stock_item` is `itemType` here: goods are kept in
      // stock, a service is not, so no second column says the same.
      isPurchaseItem: field('isPurchaseItem', {
        type: 'boolean',
        default: true,
        filterable: true,
      }),
      isSalesItem: field('isSalesItem', {
        type: 'boolean',
        default: true,
        filterable: true,
      }),
      // item.json (B19): a deferred item makes its invoice rows deferred, over `noOfMonths` (revenue) or `noOfMonthsExp` (expense).
      enableDeferredRevenue: field('enableDeferredRevenue', {
        type: 'boolean',
        default: false,
      }),
      noOfMonths: field('noOfMonths', { type: 'integer', min: 0 }),
      enableDeferredExpense: field('enableDeferredExpense', {
        type: 'boolean',
        default: false,
      }),
      noOfMonthsExp: field('noOfMonthsExp', { type: 'integer', min: 0 }),
      // item.json (B20-1): an item that is a fixed asset, the category its cards take, whether a purchase makes the cards by itself,
      // and the naming series (kept as text; erp2 numbers the cards by its numbering settings).
      isFixedAsset: field('isFixedAsset', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      assetCategory: link('assetCategory'),
      assetNamingSeries: field('assetNamingSeries', {
        type: 'string',
        maxLength: 64,
      }),
      autoCreateAssets: field('autoCreateAssets', {
        type: 'boolean',
        default: false,
      }),
      isGroupedAsset: field('isGroupedAsset', {
        type: 'boolean',
        default: false,
      }),
      // Days from ordering to arrival: the needed day of a reorder (item.json `lead_time_days`).
      leadTimeDays: field('leadTimeDays', { type: 'integer', min: 0 }),
      // K57a (item.json `has_variants`, `variant_of`, `variant_based_on`): a template varies by attributes and holds no stock; a
      // variant names its template. Only "by attribute" is made (the maker catalog is not in the app). All three are hidden while the
      // `itemVariants` switch is off (server/features/manifest.ts).
      hasVariants: field('hasVariants', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      variantOf: field('variantOf', {
        type: 'string',
        maxLength: 64,
        filterable: true,
      }),
      variantBasedOn: optionalChoice('variantBasedOn', ['itemAttribute']),
    },
    [
      // MH0a (`UOM Conversion Detail`): 1 `uom` = `conversionFactor` × the stock unit. First table of the item.
      {
        key: 'uoms',
        collection: 'itemUoms',
        title: 'catalogs.lines.uoms',
        fields: {
          uom: link('uom', { required: true }),
          conversionFactor: field('conversionFactor', {
            type: 'decimal',
            required: true,
            min: 0,
            digits: [21, 9],
          }),
        },
      },
      ...itemDefaultLines('itemDefaults', 'itemDefaultRows'),
      ...itemTaxLines('itemTaxRows', 'catalogs.lines.itemTaxes'),
      // K57a (`Item Barcode`): the codes printed on the item, each for the unit it is printed on. A code names one item (unique).
      {
        key: 'barcodes',
        collection: 'itemBarcodes',
        title: 'catalogs.lines.barcodes',
        // A code names one item, so a copy of the item does not carry it (item.json `barcodes`, `no_copy`).
        noCopy: true,
        fields: {
          barcode: field('barcode', {
            type: 'string',
            required: true,
            maxLength: 140,
          }),
          barcodeType: optionalChoice('barcodeType', BARCODE_TYPES),
          uom: link('uom', { key: 'uom' }),
        },
      },
      // K57a (`Item Variant Attribute`): what a template varies by, or the value a variant has of each.
      {
        key: 'variantAttributes',
        collection: 'itemVariantAttributes',
        title: 'catalogs.lines.variantAttributes',
        // Carried into a copy (item.json `attributes` has no `no_copy`): a copy of a template with variants needs them, and a
        // template that has no attribute is refused. The variants made from a template give their own rows in their place.
        fields: {
          attribute: link('itemAttribute', { key: 'attribute', required: true }),
          attributeValue: field('attributeValue', {
            type: 'string',
            maxLength: 140,
          }),
        },
      },
      // Đặt lại (dot-3 2.1): at or below `reorderLevel` of the warehouse (or of the group's total), ask for `reorderQty`.
      {
        key: 'itemReorders',
        collection: 'itemReorders',
        title: 'catalogs.lines.itemReorders',
        fields: {
          warehouseGroup: link('warehouse', {
            key: 'warehouseGroup',
            treeNodes: 'any',
            pickWhere: { isGroup: true },
          }),
          warehouse: link('warehouse', {
            key: 'warehouse',
            required: true,
            pickWhere: { isGroup: false },
          }),
          reorderLevel: field('reorderLevel', {
            type: 'decimal',
            min: 0,
            digits: [21, 9],
          }),
          reorderQty: field('reorderQty', {
            type: 'decimal',
            min: 0,
            digits: [21, 9],
          }),
          purpose: choice('purpose', ['purchase', 'transfer', 'issue'], {
            default: 'purchase',
          }),
          fromWarehouse: link('warehouse', { key: 'fromWarehouse' }),
        },
      },
    ],
    // The code comes from the numbering page (owner, 2026-12-18): typed while "Cho nhập tay" is on, else the series.
  ),
  catalog(
    'priceList',
    'priceLists',
    'sales',
    null,
    {
      // price_list.json: where the list applies. A list must apply to buying or selling (price_list.py 52 to 55); a customer's
      // is a selling list and a supplier's a buying one. erp2's lists were all selling lists, so selling starts on.
      buying: field('buying', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      selling: field('selling', {
        type: 'boolean',
        default: true,
        filterable: true,
      }),
    },
    [
      {
        key: 'items',
        collection: 'priceListLines',
        title: 'catalogs.lines.items',
        fields: {
          item: link('item', { required: true }),
          // MH0a: the unit the price is for; empty takes the item's stock unit (`priceListRules`).
          uom: link('uom'),
          price: field('price', {
            type: 'decimal',
            required: true,
            min: 0,
            digits: [18, 2],
          }),
        },
      },
    ],
  ),
  // After the price list, which its default price list names.
  catalog(
    'customerGroup',
    'customerGroups',
    'sales',
    null,
    {
      defaultPriceList: link('priceList', {
        key: 'defaultPriceList',
        pickWhere: { selling: true },
      }),
      paymentTerms: link('paymentTermsTemplate', { key: 'paymentTerms' }),
    },
    [
      ...partyAccountLines('customerGroupAccounts', 'receivable'),
      ...creditLimitLines('customerGroupCreditLimits'),
    ],
    // A group that has customers cannot be made a group (customer_group.py 44 to 50).
    treeOf('customerGroup', { blockGroupWhenUsed: true }),
  ),
  catalog(
    'customer',
    'customers',
    'sales',
    'KH',
    {
      customerType: choice(
        'customerType',
        ['company', 'individual', 'partnership'],
        { default: 'company' },
      ),
      customerGroup: link('customerGroup'),
      territory: link('territory'),
      // customer.json `language`, `market_segment` and `industry`.
      language: link('language'),
      marketSegment: link('marketSegment'),
      industry: link('industryType', { key: 'industry' }),
      // A customer with no price list takes its group's (docs/design/catalogs.md, "Đợt 2").
      defaultPriceList: link('priceList', {
        key: 'defaultPriceList',
        pickWhere: { selling: true },
      }),
      paymentTerms: link('paymentTermsTemplate', { key: 'paymentTerms' }),
      // A customer on hold takes no new transaction; the reason is for the people who lift it. `releaseDate` (customer.json,
      // shown when on hold) is the day it opens again; `isFrozen` stops every new transaction for anyone but the role the
      // company names (accounts/party.py 918 to 935).
      onHold: field('onHold', { type: 'boolean', default: false }),
      holdReason: field('holdReason', { type: 'string', maxLength: 255 }),
      releaseDate: field('releaseDate', { type: 'date' }),
      isFrozen: field('isFrozen', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      // customer.json `so_required` / `dn_required`: let off the order or the note that Thiết lập bán hàng asks for on every invoice.
      soRequired: field('soRequired', { type: 'boolean', default: false }),
      dnRequired: field('dnRequired', { type: 'boolean', default: false }),
      // Bên liên quan (TT133 B09 V.9, V.2.): the Thuyết minh splits receivables and payables with related parties.
      relatedParty: field('relatedParty', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      taxId: field('taxId', {
        type: 'string',
        maxLength: 32,
        searchable: true,
      }),
      // B12 (khai-bao.md, Customer `tax_category`): the tax rules pick the taxes template by it.
      taxCategory: link('taxCategory'),
      address: field('address', {
        type: 'text',
        maxLength: 1000,
        searchable: true,
      }),
      contactName: field('contactName', { type: 'string', searchable: true }),
      phone: field('phone', {
        type: 'string',
        maxLength: 32,
        searchable: true,
      }),
      email: field('email', { type: 'string', searchable: true }),
      // add-e4 (customer.json): the person who looks after the account, the currency its invoices are made in, the company bank account
      // a payment from it starts with (a company account only: customer.py 271), its website and the notes about it.
      accountManager: field('accountManager', {
        type: 'string',
        maxLength: 64,
        ref: 'user',
      }),
      defaultCurrency: field('defaultCurrency', {
        type: 'string',
        maxLength: 8,
      }),
      defaultBankAccount: link('bankAccount', {
        key: 'defaultBankAccount',
        pickWhere: { isCompanyAccount: true },
        late: true,
      }),
      website: field('website', { type: 'string', maxLength: 255 }),
      customerDetails: field('customerDetails', {
        type: 'text',
        maxLength: 5000,
      }),
    },
    [
      ...partyAccountLines('customerAccounts', 'receivable'),
      ...creditLimitLines('customerCreditLimits'),
    ],
    // The code comes from the numbering page (owner, 2026-12-18): typed while "Cho nhập tay" is on, else the series.
  ),
  // K1c: the batch of an item (ERPNext `Batch`). The batches are made by the stock receipts that name them; the list and the page of one
  // batch show its item, its one cost and the receipt that brought it. `name` is the batch number the vouchers and the ledger carry.
  catalog('batch', 'batches', 'stock', 'LO', {
    itemCode: link('item', { key: 'itemCode', required: true }),
    unitCost: field('unitCost', { type: 'decimal', min: 0, digits: [21, 9] }),
    receiptVoucherType: field('receiptVoucherType', {
      type: 'string',
      maxLength: 64,
    }),
    receiptVoucherNo: field('receiptVoucherNo', {
      type: 'string',
      maxLength: 64,
    }),
    // K57b (batch.json `manufacturing_date`, `expiry_date`, `supplier`): hidden while `batchExpiry` is off.
    manufacturingDate: field('manufacturingDate', { type: 'date' }),
    expiryDate: field('expiryDate', { type: 'date', filterable: true }),
    supplier: link('supplier', { key: 'supplier', late: true }),
  }),
  // K57b: the serial numbers of an item (ERPNext `Serial No`). The vouchers make them and move them; a person reads them, so every column
  // but the number is the system's (stock/serials.ts `SerialNoRules`). Closed with the `serialNumbers` switch.
  catalog('serialNo', 'serialNos', 'stock', 'SR', {
    itemCode: link('item', { key: 'itemCode', required: true }),
    warehouse: link('warehouse', { key: 'warehouse' }),
    batchNo: field('batchNo', { type: 'string', maxLength: 140 }),
    purchaseRate: field('purchaseRate', { type: 'decimal', min: 0, digits: [21, 9] }),
    status: choice('status', ['Active', 'Inactive', 'Consumed', 'Delivered'], { default: 'Active' }),
    referenceType: field('referenceType', { type: 'string', maxLength: 64 }),
    referenceNo: field('referenceNo', { type: 'string', maxLength: 64 }),
    postingDate: field('postingDate', { type: 'date', filterable: true }),
    warrantyPeriod: field('warrantyPeriod', { type: 'integer', min: 0 }),
    warrantyExpiryDate: field('warrantyExpiryDate', { type: 'date' }),
  }),
]
  // Owner 2026-12-21 (a worker must see no money in Sản xuất): the price an item is sold at and the rate it is valued at are in the
  // one sensitive group `price` ("Giá và chi phí", the group of Sản xuất too), so a role that does not hold it neither reads nor writes
  // them. Never given to a role by a seed. The tax rows' `maximumNetRate`/`minimumNetRate` are tax limits, not an item's price.
  .map((type) =>
    type.key === 'item'
      ? { ...type, fieldGroups: [...(type.fieldGroups ?? []), ITEM_PRICE_GROUP] }
      : type,
  )
  .map(defineDocumentType);
