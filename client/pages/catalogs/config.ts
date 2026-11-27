import {
  BookOpenText,
  CalendarClock,
  CalendarRange,
  ClipboardList,
  Contact,
  CreditCard,
  Landmark,
  Percent,
  Receipt,
  ReceiptText,
  University,
  Wallet,
  MapPinHouse,
  MapPinned,
  Package,
  Ruler,
  Shapes,
  Tags,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';

/**
 * What each catalog's screens show (docs/design/catalogs.md, "Giao diện"). The list page, the record drawer, the add
 * dialog, the picker, the module homes and the routes are built from these entries; a catalog is switched on by adding
 * its entry to `CATALOG_CONFIGS`, nothing else. Data only: the routes import this file at startup, so a catalog's own
 * components (a line editor, a summary that reads more) go in `parts.tsx`, which only the lazy pages import.
 */
export type CatalogKey =
  | 'uom'
  | 'itemGroup'
  | 'warehouse'
  | 'customerGroup'
  | 'territory'
  | 'item'
  | 'priceList'
  | 'customer'
  | 'account'
  | 'costCenter'
  | 'fiscalYear'
  | 'paymentTerm'
  | 'paymentTermsTemplate'
  | 'supplierGroup'
  | 'supplier'
  | 'bank'
  | 'bankAccount'
  | 'modeOfPayment'
  | 'salesTaxesAndChargesTemplate'
  | 'purchaseTaxesAndChargesTemplate'
  | 'itemTaxTemplate';

export type CatalogModuleKey = 'sales' | 'stock' | 'accounting' | 'purchasing';

/** A column after "Mã"; "Cập nhật" always follows the shown ones. */
export interface CatalogColumn {
  readonly field: string;
  /** A muted second line under the value, from another field (the warehouse's address). */
  readonly sub?: string;
  /** A catalog link drawn as a chip in the named record's tone (groups). */
  readonly chip?: boolean;
  /**
   * The type's own most important column: it stays at every width, with "Mã", "Tên", "Trạng thái" and "Người phụ
   * trách". The other columns leave in reverse order of their place here while the table is too narrow (table.md,
   * "Cột ưu tiên"), and come back in "Cấu hình cột".
   */
  readonly keep?: boolean;
}

/** A group of the form; each row is one field, or two that share a row from 30rem of width. */
export interface CatalogFormGroup {
  /** A translation key; a group of one field has none. */
  readonly title?: string;
  readonly rows: readonly (string | readonly [string, string])[];
}

export interface CatalogConfig {
  readonly key: CatalogKey;
  readonly icon: LucideIcon;
  readonly columns: readonly CatalogColumn[];
  /** Hidden until shown in "Cấu hình cột"; "Ngày tạo" and "Người tạo" are always among them. */
  readonly hidden?: readonly string[];
  /** The filter fields beside "Trạng thái" and "Ngày tạo"; a line field is `<line>.<field>`. */
  readonly filters?: readonly string[];
  /**
   * The catalog's main part is a child table its form cannot enter yet, so its page cannot be used: it stays out of the
   * menu and the module's home until the build group named here (docs/design/accounting-ui.md, "Chia việc build") lays
   * the line editor. The API and the data are untouched. Remove the flag when that group ships.
   */
  readonly pending?: 'U2';
  /**
   * A tree catalog (docs/design/accounting-ui.md, section 1): its list also shows as a tree with rows that open and close.
   * `parent` is the field naming the parent. `number` is the field the tree shows first and orders by (an account number).
   * `rootChips` adds the chips of the five root types over the tree. `view` is the form the list opens in until the viewer
   * chooses one.
   */
  readonly tree?: {
    readonly parent: string;
    readonly number?: string;
    readonly rootChips?: boolean;
    readonly view: 'tree' | 'table';
  };
  /** The server numbers the record with a code nobody needs to read (TK00323): no "Mã" column, no code field. */
  readonly hideCode?: boolean;
  /** No "Người phụ trách" column. */
  readonly noOwner?: boolean;
  /** The table's order until the viewer picks one: a field name, `-` before it for descending. */
  readonly defaultSort?: string;
  /** Choice fields of "No" and "Yes" drawn as a switch like "Là nhóm". */
  readonly switches?: readonly string[];
  /** Choice fields drawn as a search box over the choices, grouped (see `ACCOUNT_TYPE_GROUPS`). */
  readonly searchChoices?: readonly string[];
  /** A translation key for the search box's placeholder where it names more than code and name. */
  readonly searchHint?: string;
  /** Catalog-link fields with their own box on the toolbar, beside the Filter button; the box and its chip agree. */
  readonly quickFilters?: readonly string[];
  /** The small pieces of a phone card's third row: fields of the record. */
  readonly card?: readonly string[];
  /** `code` and the type's fields, in groups. */
  readonly form: readonly CatalogFormGroup[];
  /** Fields drawn as an amount in VND, as a number of days, and as a percentage. */
  readonly money?: readonly string[];
  readonly days?: readonly string[];
  readonly percent?: readonly string[];
  /**
   * A field shown only while a yes/no field of the form is on: `{ holdReason: 'onHold' }`. Turning the switch off empties
   * the field, so a reason never outlives the hold.
   */
  readonly showWhen?: Readonly<Record<string, string>>;
  /** How "Thêm" opens (dialogs.md, "Khi nào dùng hộp, ngăn"). */
  readonly createAs: 'dialog' | 'drawer';
  /** What a new record starts with where the type declares no default of its own. */
  readonly defaults?: Readonly<Record<string, string>>;
  /** Kept in the form by "Thêm tiếp". */
  readonly keepOnCreateMore?: readonly string[];
  /** Simple catalogs have a narrow drawer and neither comments nor attachments. */
  readonly drawer: 'simple' | 'record';
}

const simple = (
  key: CatalogKey,
  icon: LucideIcon,
  extra: Partial<CatalogConfig> = {},
): CatalogConfig => ({
  key,
  icon,
  columns: [{ field: 'name' }],
  form: [{ rows: [['code', 'name']] }],
  createAs: 'dialog',
  drawer: 'simple',
  ...extra,
});

export const CATALOG_CONFIGS: Partial<Record<CatalogKey, CatalogConfig>> = {
  uom: simple('uom', Ruler, {
    form: [{ rows: [['code', 'name'], 'wholeNumber'] }],
  }),
  itemGroup: simple('itemGroup', Shapes, {
    tree: { parent: 'parentItemGroup', view: 'tree' },
    columns: [{ field: 'name' }, { field: 'parentItemGroup', chip: true }],
    card: ['parentItemGroup'],
    form: [{ rows: [['code', 'name'], 'parentItemGroup', 'isGroup'] }],
  }),
  warehouse: simple('warehouse', MapPinHouse, {
    columns: [{ field: 'name', sub: 'address' }],
    card: ['address'],
    form: [{ rows: [['code', 'name'], 'address'] }],
  }),
  customerGroup: simple('customerGroup', UsersRound, {
    tree: { parent: 'parentCustomerGroup', view: 'tree' },
    columns: [{ field: 'name' }, { field: 'parentCustomerGroup', chip: true }],
    card: ['parentCustomerGroup'],
    form: [
      {
        rows: [
          ['code', 'name'],
          'parentCustomerGroup',
          'isGroup',
          'defaultPriceList',
        ],
      },
    ],
  }),
  territory: simple('territory', MapPinned, {
    tree: { parent: 'parentTerritory', view: 'tree' },
    columns: [{ field: 'name' }, { field: 'parentTerritory', chip: true }],
    card: ['parentTerritory'],
    form: [{ rows: [['code', 'name'], 'parentTerritory', 'isGroup'] }],
  }),
  item: {
    key: 'item',
    icon: Package,
    columns: [
      { field: 'name' },
      { field: 'itemGroup', chip: true },
      { field: 'uom' },
      { field: 'itemType' },
      { field: 'standardPrice', keep: true },
    ],
    hidden: ['maxDiscount', 'defaultWarehouse', 'description', 'note'],
    filters: ['itemGroup', 'uom', 'itemType'],
    card: ['itemGroup', 'uom', 'itemType'],
    form: [
      { title: 'catalogs.formGroups.item', rows: [['code', 'name']] },
      {
        title: 'catalogs.formGroups.classification',
        rows: ['itemType', ['itemGroup', 'uom']],
      },
      {
        title: 'catalogs.formGroups.pricing',
        rows: [['standardPrice', 'maxDiscount'], 'defaultWarehouse'],
      },
      { rows: ['description', 'note'] },
    ],
    money: ['standardPrice'],
    percent: ['maxDiscount'],
    createAs: 'dialog',
    keepOnCreateMore: ['itemGroup', 'uom', 'itemType'],
    drawer: 'record',
  },
  priceList: {
    key: 'priceList',
    icon: Tags,
    columns: [{ field: 'name' }],
    filters: ['items.item'],
    form: [{ rows: [['code', 'name']] }],
    createAs: 'drawer',
    drawer: 'record',
  },
  customer: {
    key: 'customer',
    icon: Contact,
    columns: [
      { field: 'name', sub: 'contactName' },
      { field: 'customerGroup', chip: true },
      { field: 'phone', keep: true },
      { field: 'paymentTerms', chip: true },
    ],
    // "Loại" and "Khu vực" start hidden since the list gained "Trạng thái" and "Người phụ trách": with them the table no
    // longer fits 1024px. Both stay filters, the territory has its own box, and the phone card still shows them.
    hidden: [
      'customerType',
      'territory',
      'taxId',
      'email',
      'address',
      'defaultPriceList',
    ],
    filters: ['customerType', 'customerGroup', 'territory'],
    quickFilters: ['customerGroup', 'territory'],
    searchHint: 'catalogs.customer.searchPlaceholder',
    card: ['customerGroup', 'territory', 'phone'],
    form: [
      {
        title: 'catalogs.formGroups.customer',
        rows: [['code', 'name'], 'customerType'],
      },
      {
        title: 'catalogs.formGroups.classification',
        rows: [['customerGroup', 'territory'], 'defaultPriceList'],
      },
      {
        title: 'catalogs.formGroups.contact',
        rows: [['contactName', 'phone'], 'email', 'address'],
      },
      {
        title: 'catalogs.formGroups.credit',
        rows: ['taxId', 'paymentTerms'],
      },
      {
        title: 'catalogs.formGroups.transactions',
        rows: ['onHold', 'holdReason', 'releaseDate', 'isFrozen'],
      },
    ],
    showWhen: { holdReason: 'onHold', releaseDate: 'onHold' },
    createAs: 'drawer',
    // The add drawer has no "Thêm tiếp"; these fill a new customer from a list filtered to one value.
    keepOnCreateMore: ['customerType', 'customerGroup', 'territory'],
    drawer: 'record',
  },
  supplierGroup: simple('supplierGroup', UsersRound, {
    tree: { parent: 'parentSupplierGroup', view: 'tree' },
    columns: [{ field: 'name' }, { field: 'parentSupplierGroup', chip: true }],
    card: ['parentSupplierGroup'],
    form: [
      {
        rows: [
          ['code', 'name'],
          'parentSupplierGroup',
          'isGroup',
          'paymentTerms',
        ],
      },
    ],
  }),
  supplier: {
    key: 'supplier',
    icon: Contact,
    columns: [
      { field: 'name' },
      { field: 'supplierGroup', chip: true },
      { field: 'taxId', keep: true },
      { field: 'paymentTerms', chip: true },
    ],
    hidden: ['supplierType', 'defaultPriceList'],
    filters: ['supplierType', 'supplierGroup'],
    quickFilters: ['supplierGroup'],
    card: ['supplierGroup', 'taxId'],
    form: [
      {
        title: 'catalogs.formGroups.supplier',
        rows: [['code', 'name'], 'supplierType'],
      },
      {
        title: 'catalogs.formGroups.classification',
        rows: ['supplierGroup', 'defaultPriceList'],
      },
      {
        title: 'catalogs.formGroups.credit',
        rows: ['taxId', 'paymentTerms'],
      },
      {
        title: 'catalogs.formGroups.transactions',
        rows: ['onHold', 'holdType', 'releaseDate', 'isFrozen'],
      },
    ],
    showWhen: { holdType: 'onHold', releaseDate: 'onHold' },
    createAs: 'drawer',
    keepOnCreateMore: ['supplierType', 'supplierGroup'],
    drawer: 'record',
  },
  paymentTerm: {
    key: 'paymentTerm',
    icon: CalendarClock,
    columns: [
      { field: 'name' },
      { field: 'dueDateBasedOn' },
      { field: 'creditDays', keep: true },
      { field: 'modeOfPayment', chip: true },
    ],
    hidden: ['creditMonths', 'discountType', 'description'],
    filters: ['dueDateBasedOn', 'modeOfPayment'],
    card: ['dueDateBasedOn', 'modeOfPayment'],
    form: [
      {
        rows: [
          ['code', 'name'],
          ['invoicePortion', 'modeOfPayment'],
        ],
      },
      {
        title: 'catalogs.formGroups.dueDate',
        rows: ['dueDateBasedOn', ['creditDays', 'creditMonths'], 'description'],
      },
      {
        title: 'catalogs.formGroups.discount',
        rows: [
          ['discountType', 'discount'],
          ['discountValidityBasedOn', 'discountValidity'],
        ],
      },
    ],
    percent: ['invoicePortion'],
    days: ['creditDays'],
    createAs: 'drawer',
    drawer: 'record',
  },
  paymentTermsTemplate: {
    key: 'paymentTermsTemplate',
    // The `terms` rows come with U2's line editor; until then the page cannot enter the catalog's main part.
    pending: 'U2',
    icon: ClipboardList,
    columns: [{ field: 'name' }],
    form: [{ rows: [['code', 'name'], 'allocatePaymentBasedOnPaymentTerms'] }],
    createAs: 'drawer',
    drawer: 'record',
  },
  account: {
    key: 'account',
    icon: BookOpenText,
    tree: {
      parent: 'parentAccount',
      number: 'accountNumber',
      rootChips: true,
      view: 'tree',
    },
    // The number is the account's name for people; the auto code (TK00323) stays inside for the frame.
    hideCode: true,
    noOwner: true,
    defaultSort: 'accountNumber',
    columns: [
      { field: 'accountNumber', keep: true },
      { field: 'name' },
      { field: 'accountType' },
      { field: 'parentAccount', chip: true },
    ],
    hidden: ['rootType', 'reportType', 'accountCurrency', 'balanceMustBe'],
    filters: ['rootType', 'accountType', 'isGroup'],
    searchHint: 'catalogs.account.searchPlaceholder',
    card: ['accountNumber', 'accountType', 'parentAccount'],
    // `rootType` and `reportType` follow the parent (account.py); only the chart loader sets a root's, so no form field.
    form: [
      {
        rows: [['accountNumber', 'name'], 'parentAccount', 'isGroup'],
      },
      {
        title: 'catalogs.formGroups.accountClass',
        rows: [['accountType', 'taxRate']],
      },
      {
        title: 'catalogs.formGroups.accountControl',
        rows: ['balanceMustBe', 'freezeAccount'],
      },
    ],
    switches: ['freezeAccount'],
    searchChoices: ['accountType'],
    percent: ['taxRate'],
    createAs: 'dialog',
    keepOnCreateMore: ['parentAccount'],
    drawer: 'record',
  },
  costCenter: {
    key: 'costCenter',
    icon: Landmark,
    tree: {
      parent: 'parentCostCenter',
      number: 'costCenterNumber',
      view: 'tree',
    },
    hideCode: true,
    noOwner: true,
    defaultSort: 'costCenterNumber',
    columns: [
      { field: 'costCenterNumber', keep: true },
      { field: 'name' },
      { field: 'parentCostCenter', chip: true },
    ],
    filters: ['isGroup'],
    searchHint: 'catalogs.tree.searchNumbered',
    card: ['costCenterNumber', 'parentCostCenter'],
    form: [
      {
        rows: [
          ['costCenterNumber', 'name'],
          'parentCostCenter',
          'isGroup',
        ],
      },
    ],
    createAs: 'dialog',
    keepOnCreateMore: ['parentCostCenter'],
    drawer: 'simple',
  },
  fiscalYear: {
    key: 'fiscalYear',
    icon: CalendarRange,
    columns: [
      { field: 'name' },
      { field: 'yearStartDate', keep: true },
      { field: 'yearEndDate' },
      { field: 'isShortYear' },
    ],
    hidden: ['autoCreated'],
    filters: ['yearStartDate', 'yearEndDate', 'isShortYear'],
    card: ['yearStartDate', 'yearEndDate'],
    // The dates and the short-year flag are set once (the rules); the schedule makes the next year by itself.
    form: [
      {
        rows: [
          ['code', 'name'],
          ['yearStartDate', 'yearEndDate'],
          'isShortYear',
        ],
      },
    ],
    createAs: 'dialog',
    drawer: 'simple',
  },
  bank: simple('bank', University, {
    columns: [
      { field: 'name' },
      { field: 'swiftNumber' },
      { field: 'website' },
    ],
    card: ['swiftNumber', 'website'],
    form: [
      {
        rows: [
          ['code', 'name'],
          ['swiftNumber', 'website'],
        ],
      },
    ],
  }),
  modeOfPayment: simple('modeOfPayment', Wallet, {
    // The default account row (`accounts`) comes with U2's line editor; until then the page cannot enter it.
    pending: 'U2',
    columns: [{ field: 'name' }, { field: 'modeType' }],
    filters: ['modeType'],
    card: ['modeType'],
    form: [{ rows: [['code', 'name'], 'modeType'] }],
  }),
  bankAccount: {
    key: 'bankAccount',
    icon: CreditCard,
    columns: [
      { field: 'name', sub: 'bankAccountNo' },
      { field: 'bank', chip: true },
      { field: 'companyAccount', chip: true },
    ],
    hidden: ['iban', 'branchCode'],
    filters: ['bank', 'isCompanyAccount', 'isCreditCard'],
    quickFilters: ['bank'],
    card: ['bank', 'companyAccount'],
    form: [
      {
        title: 'catalogs.formGroups.bankAccount',
        rows: [['code', 'name'], 'bank'],
      },
      {
        title: 'catalogs.formGroups.ledger',
        rows: ['isCompanyAccount', 'companyAccount'],
      },
      {
        title: 'catalogs.formGroups.numbers',
        rows: ['bankAccountNo', ['iban', 'branchCode']],
      },
      { rows: ['isDefaultAccount', 'isCreditCard'] },
    ],
    showWhen: { companyAccount: 'isCompanyAccount' },
    createAs: 'drawer',
    keepOnCreateMore: ['bank'],
    drawer: 'record',
  },
  salesTaxesAndChargesTemplate: {
    key: 'salesTaxesAndChargesTemplate',
    // The `taxes` rows come with U2's line editor; until then the page cannot enter the catalog's main part.
    pending: 'U2',
    icon: Receipt,
    columns: [{ field: 'name' }],
    filters: ['isDefault'],
    form: [{ rows: [['code', 'name'], 'isDefault'] }],
    createAs: 'drawer',
    drawer: 'record',
  },
  purchaseTaxesAndChargesTemplate: {
    key: 'purchaseTaxesAndChargesTemplate',
    // The `taxes` rows come with U2's line editor; until then the page cannot enter the catalog's main part.
    pending: 'U2',
    icon: ReceiptText,
    columns: [{ field: 'name' }],
    filters: ['isDefault'],
    form: [{ rows: [['code', 'name'], 'isDefault'] }],
    createAs: 'drawer',
    drawer: 'record',
  },
  itemTaxTemplate: {
    key: 'itemTaxTemplate',
    // The `taxes` rows come with U2's line editor; until then the page cannot enter the catalog's main part.
    pending: 'U2',
    icon: Percent,
    columns: [{ field: 'name' }, { field: 'vatKind' }],
    filters: ['vatKind'],
    card: ['vatKind'],
    form: [{ rows: [['code', 'name'], 'vatKind'] }],
    createAs: 'drawer',
    drawer: 'record',
  },
};

/** Each catalog's icon, also for those not switched on yet (a picker or a usage may name them). */
export const CATALOG_ICONS: Readonly<Record<CatalogKey, LucideIcon>> = {
  uom: Ruler,
  itemGroup: Shapes,
  warehouse: MapPinHouse,
  customerGroup: UsersRound,
  territory: MapPinned,
  item: Package,
  priceList: Tags,
  customer: Contact,
  account: BookOpenText,
  costCenter: Landmark,
  fiscalYear: CalendarRange,
  paymentTerm: CalendarClock,
  paymentTermsTemplate: ClipboardList,
  supplierGroup: UsersRound,
  supplier: Contact,
  bank: University,
  bankAccount: CreditCard,
  modeOfPayment: Wallet,
  salesTaxesAndChargesTemplate: Receipt,
  purchaseTaxesAndChargesTemplate: ReceiptText,
  itemTaxTemplate: Percent,
};

/** The subsystem a catalog's data belongs to (server/catalogs/types.ts). */
export const CATALOG_SUBSYSTEM: Readonly<Record<CatalogKey, CatalogModuleKey>> =
  {
    uom: 'stock',
    itemGroup: 'stock',
    warehouse: 'stock',
    item: 'stock',
    customerGroup: 'sales',
    territory: 'sales',
    priceList: 'sales',
    customer: 'sales',
    account: 'accounting',
    costCenter: 'accounting',
    fiscalYear: 'accounting',
    paymentTerm: 'accounting',
    paymentTermsTemplate: 'accounting',
    supplierGroup: 'purchasing',
    supplier: 'purchasing',
    bank: 'accounting',
    bankAccount: 'accounting',
    modeOfPayment: 'accounting',
    salesTaxesAndChargesTemplate: 'accounting',
    purchaseTaxesAndChargesTemplate: 'accounting',
    itemTaxTemplate: 'accounting',
  };
