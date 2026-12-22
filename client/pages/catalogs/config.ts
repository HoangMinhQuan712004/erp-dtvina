import {
  ArrowLeftRight,
  ChartPie,
  Cog,
  Waypoints,
  Workflow,
  Factory,
  Globe,
  Heading,
  Languages,
  ScrollText,
  Stamp,
  BookMarked,
  Coins,
  BadgePercent,
  MailWarning,
  BookOpenText,
  CalendarClock,
  CalendarRange,
  NotebookText,
  CalendarSync,
  CalendarX2,
  ClipboardList,
  Contact,
  HardHat,
  FolderKanban,
  Boxes,
  Hash,
  Layers,
  ListChecks,
  FlaskConical,
  LayoutTemplate,
  ListFilter,
  CreditCard,
  Landmark,
  PackageOpen,
  Percent,
  Receipt,
  ReceiptText,
  University,
  Wallet,
  MapPin,
  MapPinHouse,
  MapPinned,
  Package,
  Repeat,
  Ruler,
  SlidersHorizontal,
  Scale,
  Shapes,
  Tags,
  Timer,
  UsersRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

import type { LineRules, Rule, UnitRule } from './conditions.js';
import { CATEGORY_LINE_RULES } from '../accounting/assets/book-rules.js';

/**
 * What each catalog's screens show (docs/design/catalogs.md, "Giao diện"). The list page, the record drawer, the add
 * dialog, the picker, the module homes and the routes are built from these entries; a catalog is switched on by adding
 * its entry to `CATALOG_CONFIGS`, nothing else. Data only: the routes import this file at startup, so a catalog's own
 * components (a line editor, a summary that reads more) go in `parts.tsx`, which only the lazy pages import.
 */
export type CatalogKey =
  | 'uom'
  | 'itemGroup'
  | 'itemAttribute'
  | 'warehouse'
  | 'customerGroup'
  | 'territory'
  | 'item'
  | 'priceList'
  | 'customer'
  | 'account'
  | 'costCenter'
  | 'fiscalYear'
  | 'accountingPeriod'
  | 'paymentTerm'
  | 'paymentTermsTemplate'
  | 'supplierGroup'
  | 'buyingPlace'
  | 'supplier'
  | 'bank'
  | 'bankAccount'
  | 'modeOfPayment'
  | 'salesTaxesAndChargesTemplate'
  | 'purchaseTaxesAndChargesTemplate'
  | 'itemTaxTemplate'
  | 'project'
  | 'accountingDimension'
  | 'accountingDimensionFilter'
  | 'taxCategory'
  | 'taxRule'
  | 'dunningType'
  | 'bankAccountType'
  | 'bankAccountSubtype'
  | 'bankAccountBalance'
  | 'bankTransactionRule'
  | 'journalEntryTemplate'
  | 'autoRepeat'
  | 'subscriptionPlan'
  | 'subscription'
  | 'financialNote'
  | 'accountCategory'
  | 'financialReportTemplate'
  | 'currency'
  | 'currencyExchange'
  | 'financeBook'
  | 'location'
  | 'assetShiftFactor'
  | 'assetCategory'
  | 'maintenanceTeam'
  | 'assetMaintenance'
  | 'language'
  | 'country'
  | 'marketSegment'
  | 'taxIndustryGroup'
  | 'businessLocation'
  | 'industryType'
  | 'uomCategory'
  | 'batch'
  | 'serialNo'
  | 'qualityInspectionParameterGroup'
  | 'qualityInspectionParameter'
  | 'qualityInspectionTemplate'
  | 'letterHead'
  | 'printHeading'
  | 'termsAndConditions'
  | 'operation'
  | 'routing'
  | 'workstation';

export type CatalogModuleKey =
  | 'sales'
  | 'stock'
  | 'accounting'
  | 'purchasing'
  | 'manufacturing';

/** A column after "Mã"; "Cập nhật" always follows the shown ones. */
export interface CatalogColumn {
  readonly field: string;
  /** A muted second line under the value, from another field (the warehouse's address). */
  readonly sub?: string;
  /**
   * The type's own most important column: it stays at every width, with "Mã", "Tên", "Trạng thái" and "Người phụ
   * trách". The other columns leave in reverse order of their place here while the table is too narrow (table.md,
   * "Cột ưu tiên"), and come back in "Cấu hình cột".
   */
  readonly keep?: boolean;
}

/** A group of the form: its fields in reading order. The form lays them out by their kind (`field-layout.ts`). */
export interface CatalogFormGroup {
  /** A translation key; a group of one field has none. A group that is not a `fold` does not draw it. */
  readonly title?: string;
  /**
   * Fields used less often, in a group closed until asked, with one line of what it holds beside its title
   * (docs/design/accounting-ui.md, "Làm lại 4", luật 6). It opens by itself while a required field in it is empty or has an
   * error. Needs a `title`. Nothing is left out: every field of a fold is still there.
   */
  readonly fold?: boolean;
  /**
   * The fields in reading order. The form lays them out by their own kind (`field-layout.ts`), so no catalog pairs them by
   * hand any more (the accounting documents' own forms still do, through this type); `config.span` overrides a field's width.
   */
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
   * the screen that enters it. The API and the data are untouched. Remove the flag when that group ships. (No catalog is
   * pending since U2 laid the line editor; the flag stays for the next one.)
   */
  readonly pending?: 'U3';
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
  /** The status column starts hidden (it can be switched on): the type has more useful columns to show. */
  readonly hideStatus?: boolean;
  /** No "Người phụ trách" column. */
  readonly noOwner?: boolean;
  /** The table's order until the viewer picks one: a field name, `-` before it for descending. */
  readonly defaultSort?: string;
  /** Choice fields of "No" and "Yes" drawn as a switch like "Là nhóm". */
  readonly switches?: readonly string[];
  /** Choice fields drawn as a search box over the choices, grouped (see `ACCOUNT_TYPE_GROUPS`). */
  readonly searchChoices?: readonly string[];
  /** Text fields drawn as a taller box (`rows`), in a fixed-width font for HTML, CSS and scripts (`code`). */
  /** A line under a field, by field name, as a locale key: what the field holds when its label alone is not enough. */
  readonly fieldHints?: Readonly<Record<string, string>>;
  readonly textareas?: Readonly<
    Record<string, { readonly rows: number; readonly code?: boolean }>
  >;
  /** Text fields that hold a small image as a data URL, drawn as a picture with "Chọn ảnh" (letter head header and footer). */
  readonly imageFields?: readonly string[];
  /** String fields that hold a role key, drawn as a choice among the roles (the exempted role of an accounting period). */
  readonly roleFields?: readonly string[];
  /** String fields that hold a currency code, drawn as a choice among the switched-on currencies (the pair of an exchange rate). */
  readonly currencyFields?: readonly string[];
  /**
   * The record's heading in its drawer when its stored `name` is only an internal key (an exchange rate's is the day, the pair and
   * the sides): a translation key whose words take the record's fields and `date` as the day of the language.
   */
  readonly recordTitle?: string;
  /** Decimal fields that are rates (an exchange rate): read right-aligned with the language's grouping, never as a currency amount. */
  readonly rates?: readonly string[];
  /** The field that holds the currency of this record's amounts (ERPNext's `options: currency` on a Currency field): the unit of every amount names it. */
  readonly amountCurrency?: string;
  /**
   * String fields that name a catalog the books can hang a dimension on, drawn as a choice among them: `dimension` lists the
   * catalogs a dimension can be made of (the "Document Type" of an accounting dimension), `filter` lists those and the cost
   * centres and projects (the "Accounting Dimension" of a dimension filter). Choosing one in a new record also names the record
   * after it (`accounting_dimension.js` `document_type`). See `source-field.tsx`.
   */
  readonly sourceFields?: Readonly<Record<string, 'dimension' | 'filter'>>;
  /** The vouchers fill this catalog and a person only reads it (Số sê-ri): the list offers no add, edit, copy or delete. */
  readonly readOnly?: boolean;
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
  /**
   * ERPNext's `depends_on`, `mandatory_depends_on` and `read_only_depends_on` by field (conditions.ts): a field shows,
   * is required or is locked by the value of another. A field that depends on nothing is always there.
   */
  readonly depends?: Readonly<Record<string, Rule>>;
  readonly mandatory?: Readonly<Record<string, Rule>>;
  /** Asked for by the field table but filled by the server before it refuses (`LineRules.expected`): drawn as required only. */
  readonly expected?: Readonly<Record<string, Rule>>;
  readonly readOnlyWhen?: Readonly<Record<string, Rule>>;
  /** Why a field of `readOnlyWhen` is locked: a translation key, written under the field while the lock holds. */
  readonly lockedHints?: Readonly<Record<string, string>>;
  /** Fields that cannot be changed once the record exists (`set_only_once`, `read_only_depends_on: !__islocal`). */
  readonly lockedOnEdit?: readonly string[];
  /**
   * Fields asked for only when the record is added, never shown on one that exists (`depends_on: eval:doc.__islocal`): the item's
   * "Standard Selling Rate", which makes the Item Price and is not kept on the item.
   */
  readonly createOnly?: readonly string[];
  /** A number's unit follows another field: the discount is a share or an amount by its type. */
  readonly units?: Readonly<Record<string, UnitRule>>;
  /** The same rules for the cells of a line table, by the table's key. */
  readonly lineRules?: Readonly<Record<string, LineRules>>;
  /**
   * The accounting cells of the form fall back to a group or the company when left empty (`accounting/inherited`, shown in
   * the empty cell: "Thừa hưởng từ nhóm …"). `group` is the field naming the record's group, or its parent for a group.
   */
  readonly inherits?: { readonly group?: string };
  /** A field's share of the four-part row where its kind does not decide it well (`field-layout.ts`). */
  readonly span?: Readonly<Record<string, 1 | 2 | 3 | 4>>;
  /**
   * The fields of the short Add dialog opened from a picker (quick-create.tsx), besides every required one; its "Nhập đầy đủ"
   * shows the whole form. Left out, the dialog shows the whole form at once.
   */
  readonly quick?: readonly string[];
  /** How "Thêm" opens (dialogs.md, "Khi nào dùng hộp, ngăn"). */
  readonly createAs: 'dialog' | 'drawer';
  /** What a new record starts with where the type declares no default of its own. */
  readonly defaults?: Readonly<Record<string, string>>;
  /** Date fields a new record starts with today's date in (Frappe's `default: Today` of an auto repeat's start). */
  readonly todayFields?: readonly string[];
  /**
   * Fields the add form takes from the address (`?referenceDocument=…`): the "Lặp định kỳ" entry of a journal entry opens the
   * add form with its source already chosen.
   */
  readonly fromParams?: readonly string[];
  /** Kept in the form by "Thêm tiếp". */
  readonly keepOnCreateMore?: readonly string[];
  /** Simple catalogs have a narrow drawer and neither comments nor attachments. */
  readonly drawer: 'simple' | 'record';
  /**
   * A catalog whose main content is one line table (a price list's prices): its first tab is named after the table and says
   * its count (record-layout.md rule 5, wave 6a), instead of "Thông tin". `tab` is a translation key.
   */
  readonly mainLines?: { readonly line: string; readonly tab: string };
  /**
   * A line table with a tab of its own (an item's barcodes, mock ma-vach.html), by the table's key: the tab's value and its
   * name (a translation key). It is left out of "Thông tin"; the tab shows only while the record's description holds the table.
   */
  readonly lineTabs?: Readonly<
    Record<string, { readonly value: string; readonly tab: string }>
  >;
}

/**
 * Lines no two of which may share the same values, taken together: a price list has one price per item and unit. The first name
 * is the cell that says so.
 */
export const LINE_KEYS: Partial<
  Record<string, Readonly<Record<string, readonly string[]>>>
> = {
  priceList: { items: ['item', 'uom'] },
};

const simple = (
  key: CatalogKey,
  icon: LucideIcon,
  extra: Partial<CatalogConfig> = {},
): CatalogConfig => ({
  key,
  icon,
  columns: [{ field: 'name' }],
  form: [{ rows: ['code', 'name'] }],
  createAs: 'dialog',
  drawer: 'simple',
  ...extra,
});

export const CATALOG_CONFIGS: Partial<Record<CatalogKey, CatalogConfig>> = {
  uom: simple('uom', Ruler, {
    // By name, ascending: with no sort the server lists newest first, and the default units are all made in one run, so the
    // list started at "Yard". Only this catalog: the other lists keep the shared order (owner 2026-12-15).
    defaultSort: 'name',
    // uom.json: the name, symbol, common code and description, then the whole-number flag (`enabled` is the status of the record).
    form: [
      {
        rows: [
          'code',
          'name',
          'symbol',
          'commonCode',
          'category',
          'description',
          'wholeNumber',
        ],
      },
    ],
  }),
  itemGroup: simple('itemGroup', Shapes, {
    tree: { parent: 'parentItemGroup', view: 'tree' },
    inherits: {},
    columns: [{ field: 'name' }, { field: 'parentItemGroup' }],
    card: ['parentItemGroup'],
    form: [{ rows: ['code', 'name', 'parentItemGroup', 'isGroup'] }],
    // Eleven fields and a table: a drawer (docs/design/accounting-ui.md, "Làm lại 4", "Từng danh mục").
    createAs: 'drawer',
  }),
  // item_attribute.json (K57a): a name and, for a numeric attribute, the range and step; the values of a list are its table.
  itemAttribute: simple('itemAttribute', SlidersHorizontal, {
    columns: [{ field: 'name' }, { field: 'numericValues' }],
    card: ['numericValues'],
    form: [
      {
        rows: [
          'code',
          'name',
          'numericValues',
          'fromRange',
          'increment',
          'toRange',
        ],
      },
    ],
    // The range and step belong to a numeric attribute alone; its values are then the steps of the range.
    depends: {
      fromRange: { field: 'numericValues', filled: true },
      increment: { field: 'numericValues', filled: true },
      toRange: { field: 'numericValues', filled: true },
    },
    mandatory: {
      fromRange: { field: 'numericValues', filled: true },
      increment: { field: 'numericValues', filled: true },
      toRange: { field: 'numericValues', filled: true },
    },
    createAs: 'drawer',
    drawer: 'record',
  }),
  // warehouse.json (add-e4): a tree of places, "Tất cả kho" at the root; a group holds warehouses, a leaf holds the goods.
  warehouse: simple('warehouse', MapPinHouse, {
    tree: { parent: 'parentWarehouse', view: 'tree' },
    columns: [
      { field: 'name', sub: 'addressLine1' },
      { field: 'parentWarehouse' },
    ],
    card: ['parentWarehouse', 'addressLine1', 'city'],
    // warehouse.json "Contact" section: the email and the two phones, then the address by line; a fold, like the party's.
    form: [
      {
        rows: [
          'code',
          'name',
          'parentWarehouse',
          'isGroup',
          'warehouseType',
          'account',
        ],
      },
      {
        title: 'catalogForm.groups.contact',
        fold: true,
        rows: [
          'emailId',
          'phoneNo',
          'mobileNo',
          'addressLine1',
          'addressLine2',
          'city',
          'state',
          'pin',
        ],
      },
    ],
  }),
  customerGroup: simple('customerGroup', UsersRound, {
    tree: { parent: 'parentCustomerGroup', view: 'tree' },
    inherits: { group: 'parentCustomerGroup' },
    columns: [{ field: 'name' }, { field: 'parentCustomerGroup' }],
    card: ['parentCustomerGroup'],
    form: [
      {
        rows: [
          'code',
          'name',
          'parentCustomerGroup',
          'isGroup',
          'defaultPriceList',
          'paymentTerms',
        ],
      },
    ],
  }),
  territory: simple('territory', MapPinned, {
    tree: { parent: 'parentTerritory', view: 'tree' },
    columns: [{ field: 'name' }, { field: 'parentTerritory' }],
    card: ['parentTerritory'],
    form: [{ rows: ['code', 'name', 'parentTerritory', 'isGroup'] }],
  }),
  item: {
    key: 'item',
    icon: Package,
    lineTabs: {
      barcodes: { value: 'barcodes', tab: 'k57.barcodes.tab' },
    },
    inherits: { group: 'itemGroup' },
    columns: [
      { field: 'name' },
      { field: 'itemGroup' },
      { field: 'uom' },
      { field: 'itemType' },
    ],
    hidden: ['defaultWarehouse', 'description', 'note', 'variantOf', 'variantBasedOn'],
    filters: ['itemGroup', 'uom', 'itemType'],
    card: ['itemGroup', 'uom', 'itemType'],
    // What the item is first (name, kind, group, unit), then one titled part per side of the business that uses it: selling,
    // buying, stock. A part's switch heads it and the fields under it show only while it is on (owner 2026-12-21: the old form
    // ran every box into one grid, the warehouse beside the switches and the unit alone on its row).
    form: [
      { rows: ['code', 'name', 'itemGroup', 'itemType', 'uom', 'description'] },
      {
        title: 'catalogForm.groups.selling',
        fold: true,
        rows: ['isSalesItem', 'standardPrice', 'taxIndustryGroup'],
      },
      {
        title: 'catalogForm.groups.buying',
        fold: true,
        rows: ['isPurchaseItem', 'purchaseUom', 'leadTimeDays'],
      },
      { title: 'catalogForm.groups.stock', fold: true, rows: ['defaultWarehouse'] },
      // item.json (K57a): "Has Variants" makes the item a template; its variants carry `variantOf` and the template's own switch stays off.
      { title: 'catalogForm.groups.variants', fold: true, rows: ['hasVariants'] },
      // item.json (B19): "Deferred Revenue" and "Deferred Expense" sections; the months show only while their switch is on.
      {
        title: 'catalogForm.groups.deferred',
        fold: true,
        rows: [
          'enableDeferredRevenue',
          'noOfMonths',
          'enableDeferredExpense',
          'noOfMonthsExp',
        ],
      },
      // item.json (B20-1): "Asset" part. The category, the naming series and "auto create" show while the item is a fixed asset;
      // "grouped" also needs "auto create"; the category is required with the flag; the flag is locked for a stock item
      // (`read_only_depends_on: is_stock_item`, the app's `itemType` goods).
      {
        title: 'catalogForm.groups.fixedAsset',
        fold: true,
        rows: [
          'isFixedAsset',
          'assetCategory',
          'autoCreateAssets',
          'isGroupedAsset',
          'assetNamingSeries',
        ],
      },
      // K57c (mock chat-luong.html `mh`): closed with the `qualityInspection` switch (server/features/manifest.ts hiddenFields).
      {
        title: 'stockQuality.groups.itemForm',
        // A group with a title needs `fold` to be drawn as a section: without it its fields ran on under "Tài sản cố định" (owner 2026-12-20).
        fold: true,
        rows: [
          'inspectionRequiredBeforePurchase',
          'inspectionRequiredBeforeDelivery',
          'qualityInspectionTemplate',
        ],
      },
      { title: 'catalogForm.groups.notes', fold: true, rows: ['note'] },
    ],
    // Their words are long ("Kiểm chất lượng trước khi nhập"): half a row each, so the label stays on one line at 1165.
    span: {
      inspectionRequiredBeforePurchase: 2,
      inspectionRequiredBeforeDelivery: 2,
      // One row: the group, the kind (two words), the unit. The group leads: a half-row box after a lone quarter would jump to
      // the third part and push the unit to a row of its own (placeCells).
      itemGroup: 2,
      itemType: 1,
      purchaseUom: 2,
      leadTimeDays: 2,
    },
    // The short Add dialog opened from a picker (quick-create.tsx): what an item cannot be saved without; the rest is one click away.
    quick: ['code', 'name', 'itemGroup', 'itemType', 'uom'],
    showWhen: {
      noOfMonths: 'enableDeferredRevenue',
      noOfMonthsExp: 'enableDeferredExpense',
    },
    depends: {
      // Asked unless the item is not for sale: a project without the "Được bán" switch (`fullEntry` off) sells every item.
      standardPrice: { field: 'isSalesItem', oneOf: ['false'], not: true },
      purchaseUom: { field: 'isPurchaseItem', filled: true },
      leadTimeDays: { field: 'isPurchaseItem', filled: true },
      // Its VAT share of turnover (Luật GTGT, direct method) is a selling matter.
      taxIndustryGroup: { field: 'isSalesItem', filled: true },
      // A service is never in a warehouse.
      defaultWarehouse: { field: 'itemType', oneOf: ['goods'] },
      assetCategory: { field: 'isFixedAsset', filled: true },
      autoCreateAssets: { field: 'isFixedAsset', filled: true },
      assetNamingSeries: { field: 'isFixedAsset', filled: true },
      isGroupedAsset: {
        allOf: [
          { field: 'isFixedAsset', filled: true },
          { field: 'autoCreateAssets', filled: true },
        ],
      },
    },
    mandatory: { assetCategory: { field: 'isFixedAsset', filled: true } },
    // Đặt lại: a source warehouse only for a line that moves stock between warehouses.
    lineRules: {
      itemReorders: {
        depends: { fromWarehouse: { field: 'purpose', oneOf: ['transfer'] } },
      },
    },
    readOnlyWhen: {
      isFixedAsset: { field: 'itemType', oneOf: ['goods'] },
      // A variant is made from its template and is not a template itself (item.py).
      hasVariants: { field: 'variantOf', filled: true },
    },
    // item.py: a fixed asset is not kept in stock, so goods (which are) cannot be one: the switch says how to get there.
    lockedHints: { isFixedAsset: 'catalogs.hints.itemFixedAssetLocked' },
    money: ['standardPrice'],
    // item.json 279: shown only while the item is new, and only for a sales item (`eval:doc.__islocal && doc.is_sales_item`).
    createOnly: ['standardPrice'],
    createAs: 'drawer',
    keepOnCreateMore: ['itemGroup', 'uom', 'itemType'],
    drawer: 'record',
  },
  priceList: {
    key: 'priceList',
    icon: Tags,
    columns: [{ field: 'name' }],
    filters: ['items.item'],
    form: [{ rows: ['code', 'name'] }],
    createAs: 'drawer',
    drawer: 'record',
    mainLines: { line: 'items', tab: 'catalogs.priceList.pricesTab' },
  },
  customer: {
    key: 'customer',
    icon: Contact,
    inherits: { group: 'customerGroup' },
    columns: [
      { field: 'name', sub: 'contactName' },
      { field: 'customerGroup' },
      { field: 'phone', keep: true },
      { field: 'paymentTerms' },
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
      'defaultCurrency',
      'defaultBankAccount',
      'accountManager',
      'website',
      'customerDetails',
    ],
    currencyFields: ['defaultCurrency'],
    filters: ['customerType', 'customerGroup', 'territory'],
    quickFilters: ['customerGroup', 'territory'],
    searchHint: 'catalogs.customer.searchPlaceholder',
    card: ['customerGroup', 'territory', 'phone'],
    // Reading order only (the boxes are laid out by their kind, field-layout.ts): the name, type and group, then the territory,
    // tax number and phone on one row, the contact and email, the address, the terms and price list. The hold is a fold.
    form: [
      {
        rows: [
          'code',
          'name',
          'customerType',
          'customerGroup',
          'territory',
          'taxId',
          'taxCategory',
          'defaultCurrency',
          'defaultBankAccount',
          'paymentTerms',
          'defaultPriceList',
          'language',
        ],
      },
      // ERPNext keeps the address and contact in a collapsible section of its own: here the four boxes are a fold that reads
      // "0984968232, ngo.tung@example.vn" while closed, so a phone's form is not four rows longer (R4-4). It opens at the start
      // only while one of them has an error.
      {
        title: 'catalogForm.groups.contact',
        fold: true,
        rows: ['phone', 'contactName', 'email', 'address'],
      },
      {
        title: 'catalogForm.groups.hold',
        fold: true,
        rows: ['onHold', 'holdReason', 'releaseDate', 'isFrozen'],
      },
      // customer.json "More Info" and the account manager (add-e4): who looks after the account, the website and the notes.
      {
        title: 'catalogForm.groups.moreInfo',
        fold: true,
        rows: [
          'accountManager',
          'marketSegment',
          'industry',
          'relatedParty',
          'website',
          'customerDetails',
        ],
      },
    ],
    span: { phone: 2 },
    showWhen: { holdReason: 'onHold', releaseDate: 'onHold' },
    // The short Add dialog of a picker (owner 2026-12-21): who the customer is, the tax code an invoice prints and a phone;
    // "Nhập đầy đủ" shows the rest (customer_quick_entry.js asks a like handful).
    quick: ['code', 'name', 'customerType', 'customerGroup', 'taxId', 'phone'],
    createAs: 'drawer',
    // The add drawer has no "Thêm tiếp"; these fill a new customer from a list filtered to one value.
    keepOnCreateMore: ['customerType', 'customerGroup', 'territory'],
    drawer: 'record',
  },
  supplierGroup: simple('supplierGroup', UsersRound, {
    tree: { parent: 'parentSupplierGroup', view: 'tree' },
    inherits: { group: 'parentSupplierGroup' },
    columns: [{ field: 'name' }, { field: 'parentSupplierGroup' }],
    card: ['parentSupplierGroup'],
    form: [
      {
        rows: [
          'code',
          'name',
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
    inherits: { group: 'supplierGroup' },
    columns: [
      { field: 'name' },
      { field: 'supplierGroup' },
      { field: 'taxId', keep: true },
      { field: 'paymentTerms' },
    ],
    hidden: [
      'supplierType',
      'defaultPriceList',
      'defaultCurrency',
      'defaultBankAccount',
      'website',
      'supplierDetails',
      'contactPerson',
      'phone',
      'email',
      'address',
      'idNumber',
    ],
    currencyFields: ['defaultCurrency'],
    filters: ['supplierType', 'supplierGroup'],
    quickFilters: ['supplierGroup'],
    card: ['supplierGroup', 'taxId'],
    form: [
      {
        rows: [
          'code',
          'name',
          'supplierType',
          'supplierGroup',
          'defaultCurrency',
          'defaultBankAccount',
          'paymentTerms',
          'defaultPriceList',
          'taxId',
          'taxCategory',
          'country',
          'language',
          'idNumber',
        ],
      },
      {
        title: 'catalogForm.groups.contact',
        rows: ['contactPerson', 'phone', 'email', 'address'],
      },
      {
        title: 'catalogForm.groups.hold',
        fold: true,
        rows: ['onHold', 'holdType', 'releaseDate', 'isFrozen'],
      },
      // supplier.json "More Information" (add-e4): the website and the notes about the supplier.
      {
        title: 'catalogForm.groups.moreInfo',
        fold: true,
        rows: ['relatedParty', 'website', 'supplierDetails'],
      },
    ],
    showWhen: { holdType: 'onHold', releaseDate: 'onHold' },
    depends: { idNumber: { field: 'supplierType', oneOf: ['individual'] } },
    span: { phone: 2 },
    // The short Add dialog of a picker (owner 2026-12-21), as the customer's.
    quick: ['code', 'name', 'supplierType', 'supplierGroup', 'taxId', 'phone'],
    createAs: 'drawer',
    keepOnCreateMore: ['supplierType', 'supplierGroup'],
    drawer: 'record',
  },
  paymentTerm: {
    key: 'paymentTerm',
    noOwner: true,
    icon: CalendarClock,
    columns: [
      { field: 'name' },
      { field: 'dueDateBasedOn' },
      { field: 'creditDays', keep: true },
      { field: 'modeOfPayment' },
    ],
    hidden: ['creditMonths', 'discountType', 'description'],
    filters: ['dueDateBasedOn', 'modeOfPayment'],
    card: ['dueDateBasedOn', 'modeOfPayment'],
    // payment_term.json's order: the name, share and mode; the due date; the early-payment discount; the description last.
    form: [
      {
        rows: ['code', 'name', 'invoicePortion', 'modeOfPayment'],
      },
      {
        title: 'catalogs.formGroups.dueDate',
        rows: ['dueDateBasedOn', 'creditDays', 'creditMonths'],
      },
      { rows: ['description'] },
      {
        title: 'catalogs.formGroups.discount',
        fold: true,
        rows: [
          'discountType',
          'discount',
          'discountValidityBasedOn',
          'discountValidity',
        ],
      },
    ],
    // payment_term.json: the credit days or months by the way the due date is set; the discount's hold only with a discount.
    depends: {
      creditDays: {
        field: 'dueDateBasedOn',
        oneOf: ['daysAfterInvoiceDate', 'daysAfterEndOfInvoiceMonth'],
      },
      creditMonths: {
        field: 'dueDateBasedOn',
        oneOf: ['monthsAfterEndOfInvoiceMonth'],
      },
      discountValidityBasedOn: { field: 'discount', filled: true },
      discountValidity: { field: 'discount', filled: true },
    },
    mandatory: { discountValidity: { field: 'discount', filled: true } },
    units: {
      discount: {
        by: 'discountType',
        map: { percentage: 'percent', amount: 'money' },
        otherwise: 'percent',
      },
      discountValidity: {
        by: 'discountValidityBasedOn',
        map: { monthsAfterEndOfInvoiceMonth: 'months' },
        otherwise: 'days',
      },
      creditMonths: { by: 'dueDateBasedOn', map: {}, otherwise: 'months' },
    },
    percent: ['invoicePortion'],
    days: ['creditDays'],
    createAs: 'drawer',
    drawer: 'record',
  },
  paymentTermsTemplate: {
    key: 'paymentTermsTemplate',
    noOwner: true,
    icon: ClipboardList,
    columns: [{ field: 'name' }],
    form: [{ rows: ['code', 'name', 'allocatePaymentBasedOnPaymentTerms'] }],
    // payment_terms_template_detail.json, and the template's `toggle_reqd` of the term.
    lineRules: {
      terms: {
        depends: {
          creditDays: {
            field: 'dueDateBasedOn',
            oneOf: ['daysAfterInvoiceDate', 'daysAfterEndOfInvoiceMonth'],
          },
          creditMonths: {
            field: 'dueDateBasedOn',
            oneOf: ['monthsAfterEndOfInvoiceMonth'],
          },
          discountValidityBasedOn: { field: 'discount', filled: true },
          discountValidity: { field: 'discount', filled: true },
        },
        mandatory: {
          paymentTerm: {
            field: 'allocatePaymentBasedOnPaymentTerms',
            parent: true,
            filled: true,
          },
          discountValidity: { field: 'discount', filled: true },
        },
      },
    },
    createAs: 'drawer',
    drawer: 'record',
  },
  // dunning_type.json: the name, the fee and the yearly interest, the account and cost centre of the fee; the letter texts are its table.
  dunningType: {
    key: 'dunningType',
    noOwner: true,
    icon: MailWarning,
    columns: [
      { field: 'name' },
      { field: 'dunningFee' },
      { field: 'rateOfInterest' },
      { field: 'isDefault', keep: true },
    ],
    filters: ['isDefault'],
    card: ['dunningFee', 'rateOfInterest'],
    form: [
      { rows: ['code', 'name', 'isDefault'] },
      { rows: ['dunningFee', 'rateOfInterest'] },
      { rows: ['incomeAccount', 'costCenter'] },
    ],
    createAs: 'drawer',
    drawer: 'record',
  },
  accountingPeriod: {
    key: 'accountingPeriod',
    noOwner: true,
    icon: CalendarX2,
    // accounting_period.json: the name, the two dates and the table of closed types; the role that still posts is a fold-free field.
    columns: [
      { field: 'name' },
      { field: 'startDate', keep: true },
      { field: 'endDate' },
      { field: 'exemptedRole' },
    ],
    filters: ['startDate', 'endDate'],
    card: ['startDate', 'endDate'],
    roleFields: ['exemptedRole'],
    defaultSort: '-startDate',
    form: [{ rows: ['code', 'name', 'startDate', 'endDate', 'exemptedRole'] }],
    createAs: 'drawer',
    drawer: 'record',
  },
  project: {
    key: 'project',
    noOwner: true,
    icon: FolderKanban,
    // project.json: the name, the status, the dates, the customer and the cost centre; the long notes are a fold-free text.
    columns: [
      { field: 'name' },
      { field: 'status', keep: true },
      { field: 'customer' },
      { field: 'expectedEndDate' },
    ],
    hidden: [
      'expectedStartDate',
      'costCenter',
      'notes',
      'priority',
      'estimatedCosting',
    ],
    money: ['estimatedCosting'],
    filters: ['status', 'customer', 'expectedStartDate', 'expectedEndDate'],
    card: ['status', 'customer'],
    form: [
      {
        rows: [
          'code',
          'name',
          'status',
          'priority',
          'estimatedCosting',
          'customer',
          'costCenter',
          'expectedStartDate',
          'expectedEndDate',
          'notes',
        ],
      },
    ],
    createAs: 'drawer',
    drawer: 'record',
  },
  accountingDimension: {
    key: 'accountingDimension',
    noOwner: true,
    icon: Layers,
    hideCode: true,
    // accounting_dimension.json: the catalog its values come from, set once, and the name (the "label"); `fieldname` of ERPNext is
    // the column the server gives the dimension on every voucher, shown as a column that starts hidden.
    columns: [{ field: 'name' }, { field: 'documentType', keep: true }],
    hidden: ['fieldname'],
    filters: ['documentType'],
    card: ['documentType'],
    sourceFields: { documentType: 'dimension' },
    lockedOnEdit: ['documentType'],
    form: [{ rows: ['documentType', 'name'] }],
    createAs: 'drawer',
    drawer: 'record',
  },
  accountingDimensionFilter: {
    key: 'accountingDimensionFilter',
    noOwner: true,
    icon: ListFilter,
    hideCode: true,
    // accounting_dimension_filter.json: "Allow or restrict" shows only while the restriction on values is on
    // (`depends_on: eval:doc.apply_restriction_on_values == 1`); the two tables are below.
    columns: [
      { field: 'name' },
      { field: 'accountingDimension', keep: true },
      { field: 'allowOrRestrict' },
    ],
    filters: ['accountingDimension', 'allowOrRestrict'],
    card: ['accountingDimension', 'allowOrRestrict'],
    sourceFields: { accountingDimension: 'filter' },
    lockedOnEdit: ['accountingDimension'],
    // The switch's sentence is long: its cell takes the whole row at a phone's width (it wrapped to three lines in a half cell).
    span: { applyRestrictionOnValues: 2 },
    depends: {
      allowOrRestrict: { field: 'applyRestrictionOnValues', filled: true },
    },
    form: [
      {
        rows: [
          'name',
          'accountingDimension',
          'applyRestrictionOnValues',
          'allowOrRestrict',
        ],
      },
    ],
    createAs: 'drawer',
    drawer: 'record',
  },
  // tax_category.json: a title and the "disabled" flag (the record's active flag here). Nothing else.
  taxCategory: simple('taxCategory', BadgePercent, {
    hideCode: true,
    noOwner: true,
    form: [{ rows: ['name'] }],
  }),
  // tax_rule.json in its own order (tax_type, the template, then the filters, the dates and the priority). The ten address
  // fields, `use_for_shopping_cart` and `company` are not made (no cart, no address book, one company). `name` is a label the
  // server makes, so it is not on the form; the rule's number is the code.
  taxRule: {
    key: 'taxRule',
    icon: Scale,
    noOwner: true,
    columns: [
      { field: 'taxType', keep: true },
      { field: 'salesTaxTemplate' },
      { field: 'purchaseTaxTemplate' },
      { field: 'customer' },
      { field: 'supplier' },
      { field: 'taxCategory' },
      { field: 'priority' },
    ],
    hidden: [
      'item',
      'customerGroup',
      'supplierGroup',
      'itemGroup',
      'fromDate',
      'toDate',
    ],
    filters: [
      'taxType',
      'taxCategory',
      'customerGroup',
      'supplierGroup',
      'item',
      'fromDate',
      'toDate',
    ],
    card: ['salesTaxTemplate', 'purchaseTaxTemplate', 'taxCategory'],
    form: [
      {
        rows: [
          'taxType',
          'salesTaxTemplate',
          'purchaseTaxTemplate',
          'customer',
          'supplier',
          'item',
          'taxCategory',
          'customerGroup',
          'supplierGroup',
          'itemGroup',
          'fromDate',
          'toDate',
          'priority',
        ],
      },
    ],
    defaults: { taxType: 'sales', priority: '1' },
    // tax_rule.json `depends_on`: the sales side and the purchase side each show their own template, party and group.
    depends: {
      salesTaxTemplate: { field: 'taxType', oneOf: ['sales'] },
      customer: { field: 'taxType', oneOf: ['sales'] },
      customerGroup: { field: 'taxType', oneOf: ['sales'] },
      purchaseTaxTemplate: { field: 'taxType', oneOf: ['purchase'] },
      supplier: { field: 'taxType', oneOf: ['purchase'] },
      supplierGroup: { field: 'taxType', oneOf: ['purchase'] },
    },
    // `validate_tax_template`: a rule must name the template it chooses (the one of its side).
    mandatory: {
      salesTaxTemplate: { field: 'taxType', oneOf: ['sales'] },
      purchaseTaxTemplate: { field: 'taxType', oneOf: ['purchase'] },
    },
    span: { priority: 1, fromDate: 1, toDate: 1 },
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
      { field: 'parentAccount' },
      { field: 'rootType' },
      { field: 'accountType' },
      { field: 'isGroup' },
      { field: 'accountCurrency' },
    ],
    hidden: ['reportType', 'balanceMustBe'],
    hideStatus: true,
    filters: ['rootType', 'accountType', 'isGroup'],
    searchHint: 'catalogs.account.searchPlaceholder',
    card: ['accountNumber', 'accountType', 'parentAccount'],
    // `rootType` and `reportType` follow the parent (account.py); an account with no parent is a root and is given its own, so
    // the two cells show (and are required) only while there is no parent (`validate_mandatory`).
    // account.json's order: the name and number, the parent, group flag; then the use, its rate, the freeze and the side the
    // balance must be on. The rate is for a Tax account that is not a group, the freeze for an account that is not a group
    // (account.js 33 to 38 and 73 to 75).
    form: [
      {
        rows: ['accountNumber', 'name', 'parentAccount', 'isGroup'],
      },
      {
        title: 'catalogs.formGroups.accountRoot',
        rows: ['rootType', 'reportType'],
      },
      {
        title: 'catalogs.formGroups.accountClass',
        rows: ['accountType', 'taxRate', 'accountCurrency'],
      },
      {
        title: 'catalogs.formGroups.accountControl',
        fold: true,
        rows: ['freezeAccount', 'balanceMustBe'],
      },
      // account.json `include_in_gross`, last in the field order: shown for a profit and loss account that is not a group.
      { rows: ['includeInGross'] },
      // The term and the nature a company's own detail account carries into the balance sheet and the cash flow statement
      // (docs/design/accounting-fields/cach-lay-so.md, section 5); the due schedule is the line table under it.
      {
        title: 'catalogs.formGroups.accountTerms',
        fold: true,
        rows: [
          'originalTermMonths',
          'provisionFor',
          'cashFlowRole',
          'restrictedUse',
          'liabilityClass',
        ],
      },
    ],
    depends: {
      includeInGross: {
        allOf: [
          { field: 'reportType', oneOf: ['profitAndLoss'] },
          { field: 'isGroup', filled: false },
        ],
      },
      rootType: { field: 'parentAccount', filled: false },
      reportType: { field: 'parentAccount', filled: false },
      taxRate: {
        allOf: [
          { field: 'accountType', oneOf: ['tax'] },
          { field: 'isGroup', filled: false },
        ],
      },
      freezeAccount: { field: 'isGroup', filled: false },
      originalTermMonths: { field: 'isGroup', filled: false },
      provisionFor: { field: 'isGroup', filled: false },
      cashFlowRole: { field: 'isGroup', filled: false },
      restrictedUse: { field: 'isGroup', filled: false },
      liabilityClass: { field: 'isGroup', filled: false },
      // `account.json`: a group holds no money of its own, so it has no currency; a blank one is the company's.
      accountCurrency: { field: 'isGroup', filled: false },
    },
    mandatory: {
      rootType: { field: 'parentAccount', filled: false },
      reportType: { field: 'parentAccount', filled: false },
    },
    switches: ['freezeAccount', 'restrictedUse', 'liabilityClass'],
    fieldHints: {
      originalTermMonths: 'catalogs.hints.accountOriginalTerm',
      provisionFor: 'catalogs.hints.accountProvisionFor',
      cashFlowRole: 'catalogs.hints.accountCashFlowRole',
      restrictedUse: 'catalogs.hints.accountRestricted',
      liabilityClass: 'catalogs.hints.accountLiability',
    },
    currencyFields: ['accountCurrency'],
    searchChoices: ['accountType'],
    percent: ['taxRate'],
    createAs: 'dialog',
    keepOnCreateMore: ['parentAccount'],
    // account.js: the number, the name and the group flag are typed on a new account only; the Actions menu changes them after.
    lockedOnEdit: ['accountNumber', 'name', 'isGroup'],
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
      { field: 'parentCostCenter' },
    ],
    filters: ['isGroup'],
    lockedOnEdit: ['costCenterNumber'],
    searchHint: 'catalogs.tree.searchNumbered',
    card: ['costCenterNumber', 'parentCostCenter'],
    form: [
      {
        rows: ['costCenterNumber', 'name', 'parentCostCenter', 'isGroup'],
      },
    ],
    createAs: 'dialog',
    keepOnCreateMore: ['parentCostCenter'],
    drawer: 'simple',
  },
  // The Thuyết minh (B09) of one year: made from the year alone (the rule names it and picks its form), written in its own tab
  // (client/pages/accounting/notes), never edited as fields.
  financialNote: {
    key: 'financialNote',
    noOwner: true,
    hideCode: true,
    icon: NotebookText,
    columns: [
      { field: 'name' },
      { field: 'fiscalYear' },
      { field: 'noteForm' },
      { field: 'noteState' },
    ],
    hidden: ['finalizedAt', 'finalizedById', 'noteVersion'],
    filters: ['fiscalYear', 'noteForm', 'noteState'],
    card: ['fiscalYear', 'noteState'],
    lockedOnEdit: ['fiscalYear', 'noteForm', 'noteState'],
    // The form is picked by the server from the year; a person names one only to make the selected notes of a quarter (B09a-DN).
    form: [{ rows: ['fiscalYear', 'noteForm'] }],
    fieldHints: { noteForm: 'catalogs.hints.financialNoteForm' },
    defaultSort: '-createdAt',
    createAs: 'dialog',
    drawer: 'simple',
  },
  fiscalYear: {
    key: 'fiscalYear',
    noOwner: true,
    icon: CalendarRange,
    columns: [
      { field: 'name' },
      { field: 'yearStartDate', keep: true },
      { field: 'yearEndDate' },
      { field: 'isShortYear' },
      { field: 'statementBasis' },
    ],
    hidden: ['autoCreated'],
    filters: ['yearStartDate', 'yearEndDate', 'isShortYear'],
    card: ['yearStartDate', 'yearEndDate'],
    lockedOnEdit: ['yearStartDate', 'yearEndDate', 'isShortYear'],
    fieldHints: { statementBasis: 'catalogs.hints.fiscalYearBasis' },
    // The dates and the short-year flag are set once (the rules); the schedule makes the next year by itself.
    form: [
      {
        rows: ['code', 'name', 'yearStartDate', 'yearEndDate', 'isShortYear'],
      },
      // The set of statements the year is reported in (bctc-bo-sung.md 1).
      {
        title: 'catalogs.formGroups.fiscalYearBasis',
        rows: ['statementBasis'],
      },
      // The figures of B02-DN codes 70 and 71 the ledger does not hold (cach-lay-so.md); empty for a company that is not a joint-stock one.
      {
        title: 'catalogs.formGroups.fiscalYearShares',
        fold: true,
        rows: [
          'weightedOrdinaryShares',
          'potentialOrdinaryShares',
          'welfareFundProvision',
          'profitAdjustment',
          'dilutiveAdjustment',
        ],
      },
    ],
    createAs: 'dialog',
    drawer: 'simple',
  },
  bank: simple('bank', University, {
    noOwner: true,
    columns: [
      { field: 'name' },
      { field: 'swiftNumber' },
      { field: 'website' },
    ],
    card: ['swiftNumber', 'website'],
    form: [
      {
        rows: ['code', 'name', 'swiftNumber', 'website'],
      },
    ],
  }),
  modeOfPayment: simple('modeOfPayment', Wallet, {
    noOwner: true,
    columns: [{ field: 'name' }, { field: 'modeType' }],
    filters: ['modeType'],
    card: ['modeType'],
    form: [{ rows: ['code', 'name', 'modeType'] }],
  }),
  // bank_account_type.json and bank_account_subtype.json: a name each (the bank account's kind, such as Current or Savings).
  bankAccountType: simple('bankAccountType', Shapes, { noOwner: true }),
  bankAccountSubtype: simple('bankAccountSubtype', Tags, { noOwner: true }),
  // bank_account_balance.json: the closing balance a statement states for a bank account on a day. The record's name is made by the
  // server from the two, so the form asks for the account, the day and the balance only.
  bankAccountBalance: {
    key: 'bankAccountBalance',
    icon: Scale,
    noOwner: true,
    hideCode: true,
    columns: [
      { field: 'bankAccount' },
      { field: 'date' },
      { field: 'balance' },
    ],
    hidden: ['name'],
    filters: ['bankAccount', 'date'],
    card: ['bankAccount', 'date', 'balance'],
    form: [{ rows: ['bankAccount', 'date', 'balance'] }],
    createAs: 'drawer',
    drawer: 'record',
  },
  // bank_transaction_rule.json: what a transaction looks like (type, amounts, description conditions) and what the rule makes of it
  // (a payment for a party, or a bank entry on an account). The two tables are the description conditions and the entry's accounts.
  bankTransactionRule: {
    key: 'bankTransactionRule',
    icon: ListFilter,
    noOwner: true,
    columns: [
      { field: 'name' },
      { field: 'classifyAs' },
      { field: 'transactionType' },
      { field: 'priority' },
    ],
    filters: ['classifyAs', 'transactionType'],
    card: ['classifyAs', 'transactionType', 'priority'],
    form: [
      { rows: ['code', 'name', 'priority'] },
      {
        rows: ['transactionType', 'minAmount', 'maxAmount', 'ruleDescription'],
      },
      {
        rows: ['classifyAs', 'bankEntryType', 'account', 'partyType', 'party'],
      },
    ],
    defaults: { transactionType: 'any' },
    // The party and the account follow what the rule makes: a payment names a party, a bank entry an account.
    depends: {
      party: { field: 'partyType', filled: true },
      account: { field: 'classifyAs', oneOf: ['bankEntry'] },
      bankEntryType: { field: 'classifyAs', oneOf: ['bankEntry'] },
      partyType: { field: 'classifyAs', oneOf: ['payment'] },
    },
    createAs: 'drawer',
    drawer: 'record',
  },
  bankAccount: {
    key: 'bankAccount',
    noOwner: true,
    // The server names the account `account_name - bank` (bank_account.py:53): that code repeats the name and the bank and was 490px wide
    // in the "Mã" column (the list scrolled sideways at 768, catalog-list-fit). The list shows the account's name as ERPNext's does.
    hideCode: true,
    icon: CreditCard,
    columns: [
      { field: 'name', sub: 'bankAccountNo' },
      { field: 'bank' },
      { field: 'companyAccount' },
    ],
    hidden: ['iban', 'branchCode'],
    filters: ['bank', 'isCompanyAccount', 'isCreditCard'],
    quickFilters: ['bank'],
    card: ['bank', 'companyAccount'],
    form: [
      {
        title: 'catalogs.formGroups.bankAccount',
        rows: ['code', 'name', 'bank', 'bankAccountNo'],
      },
      {
        title: 'catalogs.formGroups.ledger',
        rows: ['isCompanyAccount', 'companyAccount', 'currency'],
      },
      { rows: ['accountType', 'accountSubtype'] },
      { rows: ['isDefaultAccount', 'isCreditCard'] },
      {
        title: 'catalogs.formGroups.partyOfAccount',
        fold: true,
        rows: ['partyType', 'party'],
      },
      {
        title: 'catalogForm.groups.international',
        fold: true,
        rows: ['iban', 'branchCode'],
      },
    ],
    // Decision 5: the currency of the deposit.
    currencyFields: ['currency'],
    showWhen: {
      companyAccount: 'isCompanyAccount',
      currency: 'isCompanyAccount',
    },
    // bank_account.json: the party is chosen once its type is (a dynamic link).
    depends: { party: { field: 'partyType', filled: true } },
    createAs: 'drawer',
    keepOnCreateMore: ['bank'],
    drawer: 'record',
  },
  salesTaxesAndChargesTemplate: {
    key: 'salesTaxesAndChargesTemplate',
    noOwner: true,
    icon: Receipt,
    columns: [{ field: 'name' }],
    filters: ['isDefault'],
    form: [{ rows: ['code', 'name', 'isDefault', 'taxCategory'] }],
    lineRules: {
      taxes: {
        // accounts.js `setup_tax_filters` and taxes.py: no account before the type; the type decides which of rate and
        // amount is typed; a row refers to another only on the previous row's amount or total.
        depends: {
          rowId: {
            field: 'chargeType',
            oneOf: ['onPreviousRowAmount', 'onPreviousRowTotal'],
          },
        },
        mandatory: {
          rowId: {
            field: 'chargeType',
            oneOf: ['onPreviousRowAmount', 'onPreviousRowTotal'],
          },
        },
        readOnly: {
          accountHead: { field: 'chargeType', filled: false },
          rate: { field: 'chargeType', oneOf: ['actual'] },
          taxAmount: { field: 'chargeType', oneOf: ['actual'], not: true },
          includedInPrintRate: { field: 'chargeType', oneOf: ['actual'] },
        },
      },
    },
    createAs: 'drawer',
    drawer: 'record',
  },
  purchaseTaxesAndChargesTemplate: {
    key: 'purchaseTaxesAndChargesTemplate',
    noOwner: true,
    icon: ReceiptText,
    columns: [{ field: 'name' }],
    filters: ['isDefault'],
    form: [{ rows: ['code', 'name', 'isDefault', 'taxCategory'] }],
    lineRules: {
      taxes: {
        // accounts.js `setup_tax_filters` and taxes.py: no account before the type; the type decides which of rate and
        // amount is typed; a row refers to another only on the previous row's amount or total.
        depends: {
          rowId: {
            field: 'chargeType',
            oneOf: ['onPreviousRowAmount', 'onPreviousRowTotal'],
          },
        },
        mandatory: {
          rowId: {
            field: 'chargeType',
            oneOf: ['onPreviousRowAmount', 'onPreviousRowTotal'],
          },
        },
        readOnly: {
          accountHead: { field: 'chargeType', filled: false },
          rate: { field: 'chargeType', oneOf: ['actual'] },
          taxAmount: { field: 'chargeType', oneOf: ['actual'], not: true },
          includedInPrintRate: [
            { field: 'chargeType', oneOf: ['actual'] },
            { field: 'category', oneOf: ['valuation'] },
          ],
        },
      },
    },
    createAs: 'drawer',
    drawer: 'record',
  },
  itemTaxTemplate: {
    key: 'itemTaxTemplate',
    noOwner: true,
    icon: Percent,
    columns: [{ field: 'name' }, { field: 'vatKind' }],
    filters: ['vatKind'],
    card: ['vatKind'],
    form: [{ rows: ['code', 'name', 'vatKind'] }],
    // item_tax_template.json: a rate is locked while the row is "not applicable".
    lineRules: {
      taxes: {
        readOnly: { taxRate: { field: 'notApplicable', filled: true } },
      },
    },
    createAs: 'drawer',
    drawer: 'record',
  },
  // journal_entry_template.json: the title, the entry type and the opening flag; the account rows are its table. "Multi currency"
  // is not drawn: this phase has one currency, as the journal entry's own form (`CARRIED_HEAD`).
  journalEntryTemplate: {
    key: 'journalEntryTemplate',
    noOwner: true,
    hideCode: true,
    icon: LayoutTemplate,
    columns: [
      { field: 'name' },
      { field: 'voucherType', keep: true },
      { field: 'isOpening' },
    ],
    filters: ['voucherType', 'isOpening'],
    card: ['voucherType'],
    form: [{ rows: ['name', 'voucherType', 'isOpening'] }],
    createAs: 'drawer',
    drawer: 'record',
  },
  // The two catalogs of the financial reports (B16): the group an account reports under, and the template whose rows make a
  // statement. Fields and lines are the server's (`server/accounting/financial/template.ts`); the rows' own checks run on save
  // and "Kiểm trước" (parts) asks for them without saving.
  // B17 (docs/design/accounting-fields/gd3-ngoai-te.md; ERPNext Currency, Currency Exchange, Finance Book). The code of a currency is its
  // `name` and is set once; "Trạng thái" is `enabled`. A rate's date, pair and sides are set once (currency_exchange.js).
  currency: simple('currency', Coins, {
    noOwner: true,
    hideCode: true,
    columns: [
      { field: 'name', keep: true },
      { field: 'currencyName' },
      { field: 'symbol' },
      { field: 'numberFormat' },
    ],
    hidden: [
      'fraction',
      'fractionUnits',
      'smallestFractionValue',
      'symbolOnRight',
    ],
    card: ['currencyName', 'symbol'],
    lockedOnEdit: ['name'],
    form: [
      { rows: ['name', 'currencyName', 'symbol', 'numberFormat'] },
      {
        title: 'accounting.currency.moreGroup',
        fold: true,
        rows: [
          'symbolOnRight',
          'fraction',
          'fractionUnits',
          'smallestFractionValue',
        ],
      },
    ],
  }),
  currencyExchange: simple('currencyExchange', ArrowLeftRight, {
    noOwner: true,
    hideCode: true,
    defaultSort: '-date',
    columns: [
      { field: 'date', keep: true },
      { field: 'fromCurrency' },
      { field: 'toCurrency' },
      { field: 'exchangeRate' },
      { field: 'forBuying' },
      { field: 'forSelling' },
    ],
    filters: ['date', 'fromCurrency', 'toCurrency', 'forBuying', 'forSelling'],
    card: ['fromCurrency', 'toCurrency', 'exchangeRate'],
    rates: ['exchangeRate'],
    recordTitle: 'accounting.currencyExchange.recordTitle',
    currencyFields: ['fromCurrency', 'toCurrency'],
    lockedOnEdit: [
      'date',
      'fromCurrency',
      'toCurrency',
      'forBuying',
      'forSelling',
    ],
    form: [
      {
        rows: [
          'date',
          'fromCurrency',
          'toCurrency',
          'exchangeRate',
          'forBuying',
          'forSelling',
        ],
      },
    ],
  }),
  financeBook: simple('financeBook', BookMarked, { noOwner: true }),
  // location.json (B20-1): a tree of places, "Tất cả vị trí" at the root. The container flag and the coordinates are kept (add-e1); the drawn map and
  // the `area` it gives (read only there) are not: the app has no map part.
  // Nơi thu mua (buying list's place): named by its own name, one address. The head of a bảng kê thu mua picks it.
  buyingPlace: simple('buyingPlace', MapPin, {
    noOwner: true,
    columns: [{ field: 'name' }, { field: 'address' }],
    card: ['address'],
    form: [{ rows: ['name', 'address'] }],
  }),
  location: simple('location', MapPin, {
    noOwner: true,
    tree: { parent: 'parentLocation', view: 'tree' },
    columns: [{ field: 'name' }, { field: 'parentLocation' }],
    card: ['parentLocation'],
    form: [
      {
        rows: [
          'code',
          'name',
          'parentLocation',
          'isContainer',
          'isGroup',
          'latitude',
          'longitude',
        ],
      },
    ],
  }),
  // The masters ERPNext and Frappe give the other catalogs to name (the owner's order of 2026-12-01).
  // language.json: the name is the language code; the formats are a fold, since a person seldom sets them.
  language: simple('language', Languages, {
    noOwner: true,
    columns: [{ field: 'name' }, { field: 'languageName' }],
    card: ['languageName'],
    fieldHints: { name: 'catalogs.hints.languageCode' },
    form: [
      { rows: ['name', 'languageName', 'flag', 'basedOn'] },
      {
        title: 'catalogForm.groups.formats',
        fold: true,
        rows: ['dateFormat', 'timeFormat', 'numberFormat', 'firstDayOfTheWeek'],
      },
    ],
  }),
  // country.json: the name, the ISO code, the date and time formats and the time zones.
  country: simple('country', Globe, {
    noOwner: true,
    columns: [{ field: 'name' }, { field: 'countryCode', keep: true }],
    card: ['countryCode'],
    filters: ['countryCode'],
    form: [
      {
        rows: ['name', 'countryCode', 'dateFormat', 'timeFormat', 'timeZones'],
      },
    ],
    textareas: { timeZones: { rows: 3 } },
  }),
  marketSegment: simple('marketSegment', ChartPie, { noOwner: true }),
  // Bán hàng đợt 6: the four tax industry groups of Điều 12.2 Luật GTGT with a rate by the day it applies from (the table is the line
  // `rates`), and the places a sale is made from. The name of a group is the law's own words, so it is long: the list shows it whole.
  taxIndustryGroup: simple('taxIndustryGroup', Percent, {
    noOwner: true,
    defaultSort: 'code',
    columns: [{ field: 'name' }],
    form: [{ rows: ['code', 'name', 'description'] }],
    createAs: 'drawer',
    drawer: 'record',
  }),
  businessLocation: simple('businessLocation', MapPin, {
    noOwner: true,
    // Named by its name on the phone card and the table; the code ("TS") stays in the form.
    hideCode: true,
    defaultSort: '-isHead',
    columns: [{ field: 'name', sub: 'address' }, { field: 'province' }, { field: 'isHead' }],
    card: ['province', 'isHead'],
    form: [
      {
        rows: [
          'code',
          'name',
          'isHead',
          'address',
          'province',
          'tcEinvoiceCode',
          'openedOn',
          'closedOn',
        ],
      },
    ],
    fieldHints: { tcEinvoiceCode: 'catalogs.businessLocation.codeHint' },
    createAs: 'drawer',
    drawer: 'record',
  }),
  // Sản xuất, dot 0 (docs/design/san-xuat-fields/dot-0-nen.md; mock `thiet-lap`, states `cong-doan` and `tram`). The parts of the hourly cost,
  // the normal capacity and the cost account are hidden by the server with Kế toán off, so the form and the table follow it.
  workstation: simple('workstation', Cog, {
    columns: [
      { field: 'name' },
      { field: 'hourRate', keep: true },
      { field: 'warehouseId' },
    ],
    card: ['hourRate', 'warehouseId'],
    form: [
      { rows: ['code', 'name', 'warehouseId', 'description'] },
      {
        title: 'catalogForm.groups.workstationCost',
        rows: [
          'hourRate',
          'hourRateLabour',
          'hourRateElectricity',
          'hourRateRent',
          'hourRateConsumable',
        ],
      },
      {
        title: 'catalogForm.groups.workstationBooks',
        rows: ['normalCapacityHours', 'operatingComponentAccountId'],
      },
    ],
    money: [
      'hourRate',
      'hourRateLabour',
      'hourRateElectricity',
      'hourRateRent',
      'hourRateConsumable',
    ],
    fieldHints: {
      hourRate: 'catalogs.hints.workstationHourRate',
      normalCapacityHours: 'catalogs.hints.workstationCapacity',
      operatingComponentAccountId: 'catalogs.hints.workstationAccount',
    },
    // The total is the sum of the parts once one is given (workstation.py `set_hour_rate`): then it is read only (form-derive.ts keeps it).
    readOnlyWhen: {
      hourRate: [
        { field: 'hourRateLabour', filled: true },
        { field: 'hourRateElectricity', filled: true },
        { field: 'hourRateRent', filled: true },
        { field: 'hourRateConsumable', filled: true },
      ],
    },
    span: { normalCapacityHours: 2 },
    textareas: { description: { rows: 3 } },
    createAs: 'drawer',
    drawer: 'record',
    noOwner: true,
  }),
  operation: simple('operation', Workflow, {
    columns: [{ field: 'name' }, { field: 'defaultWorkstationId' }],
    card: ['defaultWorkstationId'],
    form: [{ rows: ['code', 'name', 'defaultWorkstationId', 'description'] }],
    textareas: { description: { rows: 3 } },
    noOwner: true,
  }),
  // Sản xuất, dot 1: the routing, a named set of operations a BOM takes (docs/design/san-xuat-fields/dot-1-bom.md 2.7). Its table is the
  // first tab, drawn by `manufacturing/routing-lines.tsx` with the same component as a BOM's operations.
  routing: simple('routing', Waypoints, {
    columns: [{ field: 'name' }, { field: 'operationCount', keep: true }],
    card: ['operationCount'],
    form: [{ rows: ['code', 'name', 'description'] }],
    textareas: { description: { rows: 3 } },
    createAs: 'drawer',
    drawer: 'record',
    noOwner: true,
    mainLines: { line: 'operations', tab: 'catalogs.routing.operationsTab' },
  }),
  industryType: simple('industryType', Factory, { noOwner: true }),
  uomCategory: simple('uomCategory', Ruler, { noOwner: true }),
  // K1c: the batches an item is kept in; the receipts make them, so the list is read first (item, cost, receipt) and the form is small.
  batch: simple('batch', Boxes, {
    defaultSort: 'name',
    columns: [
      { field: 'name' },
      { field: 'itemCode' },
      { field: 'unitCost' },
      { field: 'receiptVoucherNo' },
      // K57b: shown only while Lô và hạn dùng is on (the server drops the fields when it is off).
      { field: 'manufacturingDate' },
      { field: 'expiryDate' },
    ],
    card: ['itemCode', 'unitCost', 'expiryDate'],
    money: ['unitCost'],
    // The batch number is its name; the receipt that made it is its owner, so neither a code nor a person column.
    hideCode: true,
    noOwner: true,
    form: [
      {
        rows: [
          'name',
          'itemCode',
          'unitCost',
          'receiptVoucherNo',
          'manufacturingDate',
          'expiryDate',
          'supplier',
        ],
      },
    ],
    filters: ['itemCode', 'expiryDate'],
    createAs: 'drawer',
  }),
  // K57c (quality_inspection_parameter_group.json): a heading under which the parameters are listed.
  qualityInspectionParameterGroup: simple('qualityInspectionParameterGroup', Layers, {
    form: [{ rows: ['name'] }],
    columns: [{ field: 'name' }],
  }),
  // K57c (quality_inspection_parameter.json): what is measured or looked at, with the group it is listed under.
  qualityInspectionParameter: simple('qualityInspectionParameter', ListChecks, {
    form: [{ rows: ['name', 'parameterGroup', 'description'] }],
    columns: [{ field: 'name' }, { field: 'parameterGroup' }],
    card: ['parameterGroup'],
    filters: ['parameterGroup'],
    createAs: 'drawer',
    drawer: 'record',
  }),
  // K57c (quality_inspection_template.json): the parameters an item is inspected by, with the standard of each.
  qualityInspectionTemplate: simple('qualityInspectionTemplate', FlaskConical, {
    form: [{ rows: ['name'] }],
    columns: [{ field: 'name' }],
    // A number is judged between two limits, a word against its standard value, and either by a formula when that is chosen.
    lineRules: {
      parameters: {
        depends: {
          minValue: {
            allOf: [
              { field: 'numeric', oneOf: ['true'] },
              { field: 'formulaBasedCriteria', oneOf: ['false'] },
            ],
          },
          maxValue: {
            allOf: [
              { field: 'numeric', oneOf: ['true'] },
              { field: 'formulaBasedCriteria', oneOf: ['false'] },
            ],
          },
          value: { field: 'numeric', oneOf: ['false'] },
          acceptanceFormula: { field: 'formulaBasedCriteria', oneOf: ['true'] },
        },
      },
    },
    createAs: 'drawer',
    drawer: 'record',
  }),
  // K57b: serial numbers are made and moved by the vouchers; the list is read only (docs/design/kho-ui-k57.md, mục 3).
  serialNo: simple('serialNo', Hash, {
    defaultSort: 'name',
    columns: [
      { field: 'name' },
      { field: 'itemCode' },
      { field: 'warehouse' },
      { field: 'batchNo' },
      { field: 'status' },
      { field: 'warrantyExpiryDate' },
    ],
    card: ['itemCode', 'warehouse', 'status'],
    hideCode: true,
    noOwner: true,
    form: [
      {
        rows: [
          'name',
          'itemCode',
          'warehouse',
          'batchNo',
          'status',
          'purchaseRate',
          'referenceNo',
          'postingDate',
          'warrantyPeriod',
          'warrantyExpiryDate',
        ],
      },
    ],
    filters: ['itemCode', 'warehouse', 'status'],
    readOnly: true,
    createAs: 'drawer',
  }),
  printHeading: simple('printHeading', Heading, {
    noOwner: true,
    form: [{ rows: ['name', 'description'] }],
    textareas: { description: { rows: 3 } },
  }),
  // letter_head.json: a header and a footer, each an image or HTML; the image is made into the HTML when it is saved (letter_head.py).
  letterHead: {
    key: 'letterHead',
    icon: Stamp,
    noOwner: true,
    columns: [
      { field: 'name', keep: true },
      { field: 'letterHeadFor' },
      { field: 'source' },
      { field: 'isDefault' },
    ],
    filters: ['letterHeadFor', 'source', 'isDefault'],
    card: ['letterHeadFor', 'source', 'isDefault'],
    form: [
      {
        rows: ['name', 'letterHeadFor', 'source', 'footerSource', 'isDefault'],
      },
      {
        title: 'catalogForm.groups.letterHeader',
        rows: [
          'image',
          'align',
          'imageWidth',
          'imageHeight',
          'content',
          'customCss',
          'headerScript',
        ],
      },
      {
        title: 'catalogForm.groups.letterFooter',
        rows: [
          'footerImage',
          'footerAlign',
          'footerImageWidth',
          'footerImageHeight',
          'footer',
          'footerScript',
        ],
      },
    ],
    depends: {
      align: { field: 'source', oneOf: ['image'] },
      image: { field: 'source', oneOf: ['image'] },
      imageWidth: { field: 'source', oneOf: ['image'] },
      imageHeight: { field: 'source', oneOf: ['image'] },
      content: { field: 'source', oneOf: ['html'] },
      customCss: { field: 'source', oneOf: ['html'] },
      headerScript: { field: 'source', oneOf: ['html'] },
      footerAlign: { field: 'footerSource', oneOf: ['image'] },
      footerImage: { field: 'footerSource', oneOf: ['image'] },
      footerImageWidth: { field: 'footerSource', oneOf: ['image'] },
      footerImageHeight: { field: 'footerSource', oneOf: ['image'] },
      footer: { field: 'footerSource', oneOf: ['html'] },
      footerScript: { field: 'footerSource', oneOf: ['html'] },
    },
    imageFields: ['image', 'footerImage'],
    // The image takes a row; its alignment, width and height then share the next one (2 + 1 + 1 parts), so the last row lines up.
    span: {
      isDefault: 2,
      image: 4,
      footerImage: 4,
      align: 2,
      footerAlign: 2,
      imageWidth: 1,
      imageHeight: 1,
      footerImageWidth: 1,
      footerImageHeight: 1,
    },
    textareas: {
      content: { rows: 8, code: true },
      customCss: { rows: 5, code: true },
      headerScript: { rows: 5, code: true },
      footer: { rows: 8, code: true },
      footerScript: { rows: 5, code: true },
    },
    createAs: 'drawer',
    drawer: 'record',
  },
  // terms_and_conditions.json: a title, where it applies and the text.
  termsAndConditions: {
    key: 'termsAndConditions',
    icon: ScrollText,
    noOwner: true,
    columns: [
      { field: 'name', keep: true },
      { field: 'selling' },
      { field: 'buying' },
    ],
    filters: ['selling', 'buying'],
    card: ['selling', 'buying'],
    form: [
      {
        rows: [
          'name',
          'selling',
          'buying',
          'copyAttachmentsToTransaction',
          'terms',
        ],
      },
    ],
    fieldHints: { name: 'catalogs.hints.termsTitle' },
    textareas: { terms: { rows: 10 } },
    createAs: 'drawer',
    drawer: 'record',
  },
  // asset_shift_factor.json: the name, the factor and the one default.
  assetShiftFactor: simple('assetShiftFactor', Timer, {
    noOwner: true,
    columns: [
      { field: 'name' },
      { field: 'shiftFactor', keep: true },
      { field: 'isDefault' },
    ],
    filters: ['isDefault'],
    card: ['shiftFactor', 'isDefault'],
    form: [{ rows: ['code', 'name', 'shiftFactor', 'isDefault'] }],
  }),
  // asset_category.json: the name, the depreciation books a new card takes, the accounts, and the two flags (asset_category.js).
  assetCategory: {
    key: 'assetCategory',
    noOwner: true,
    icon: Boxes,
    columns: [
      { field: 'name' },
      { field: 'enableCwipAccounting' },
      { field: 'nonDepreciableCategory' },
    ],
    filters: ['enableCwipAccounting', 'nonDepreciableCategory'],
    card: ['enableCwipAccounting', 'nonDepreciableCategory'],
    form: [
      { rows: ['code', 'name'] },
      { rows: ['enableCwipAccounting', 'nonDepreciableCategory'] },
    ],
    // Two switches with long labels: a quarter of the row wrapped the first to three lines at 768, so each takes half.
    span: { enableCwipAccounting: 2, nonDepreciableCategory: 2 },
    lineRules: CATEGORY_LINE_RULES,
    createAs: 'drawer',
    drawer: 'record',
  },
  // asset_maintenance_team.json: the team's name, its manager and the members with their roles.
  maintenanceTeam: {
    key: 'maintenanceTeam',
    noOwner: true,
    icon: HardHat,
    columns: [{ field: 'name' }, { field: 'maintenanceManager', keep: true }],
    filters: ['maintenanceManager'],
    card: ['maintenanceManager'],
    form: [{ rows: ['name', 'maintenanceManager'] }],
    createAs: 'drawer',
    drawer: 'record',
  },
  // asset_maintenance.json: the card kept, its team, and the tasks. The record is named by the card, so there is no code to type;
  // the kind of link is fixed (`reference_doctype`) and the card's category and item are the server's.
  assetMaintenance: {
    key: 'assetMaintenance',
    noOwner: true,
    icon: Wrench,
    columns: [
      { field: 'asset' },
      { field: 'itemName' },
      { field: 'maintenanceTeam', keep: true },
      { field: 'maintenanceManager' },
    ],
    hidden: ['referenceDoctype', 'assetCategory', 'itemCode'],
    filters: ['maintenanceTeam', 'maintenanceManager', 'assetCategory'],
    card: ['itemName', 'maintenanceTeam'],
    form: [{ rows: ['referenceDoctype', 'asset', 'maintenanceTeam'] }],
    fromParams: ['referenceDoctype', 'asset'],
    createAs: 'drawer',
    drawer: 'record',
  },
  accountCategory: simple('accountCategory', Tags, {
    noOwner: true,
    columns: [{ field: 'name' }, { field: 'rootType', keep: true }],
    card: ['rootType'],
    filters: ['rootType'],
    form: [{ rows: ['name', 'rootType', 'description'] }],
  }),
  financialReportTemplate: {
    key: 'financialReportTemplate',
    noOwner: true,
    icon: LayoutTemplate,
    columns: [
      { field: 'name' },
      { field: 'reportType', keep: true },
      { field: 'columnLayout' },
    ],
    filters: ['reportType', 'columnLayout'],
    card: ['reportType'],
    form: [
      {
        rows: [
          'name',
          'reportType',
          'columnLayout',
          'compareDefault',
          'negativeStyle',
        ],
      },
    ],
    createAs: 'drawer',
    drawer: 'record',
  },
  // auto_repeat.json (Frappe): the source, the dates, then the schedule, then the notification. `name` is the record's own code
  // (AUT-AR-00001) and is not typed. The next date and the status are the server's; they are in the record's summary.
  autoRepeat: {
    key: 'autoRepeat',
    noOwner: true,
    icon: Repeat,
    columns: [
      { field: 'referenceDocument' },
      { field: 'frequency' },
      { field: 'nextScheduleDate' },
      { field: 'repeatStatus', keep: true },
    ],
    hidden: ['startDate', 'endDate', 'referenceDoctype'],
    filters: [
      'referenceDoctype',
      'frequency',
      'repeatStatus',
      'startDate',
      'endDate',
      'nextScheduleDate',
    ],
    card: ['frequency', 'nextScheduleDate'],
    // The weekly table shows with the weekly frequency; the day of the month with the month-based ones when "last day" is off.
    depends: {
      repeatOnLastDay: { field: 'frequency', oneOf: ['monthly'] },
      repeatOnDay: {
        allOf: [
          {
            field: 'frequency',
            oneOf: ['monthly', 'quarterly', 'halfYearly', 'yearly'],
          },
          { field: 'repeatOnLastDay', filled: false },
        ],
      },
      recipients: { field: 'notifyByEmail', filled: true },
      subject: { field: 'notifyByEmail', filled: true },
      message: { field: 'notifyByEmail', filled: true },
    },
    mandatory: {
      recipients: { field: 'notifyByEmail', filled: true },
    },
    form: [
      {
        rows: [
          'referenceDoctype',
          'referenceDocument',
          'submitOnCreation',
          'startDate',
          'endDate',
          'disabled',
        ],
      },
      {
        title: 'catalogs.autoRepeat.groups.schedule',
        rows: ['frequency', 'repeatOnLastDay', 'repeatOnDay'],
      },
      {
        title: 'catalogs.autoRepeat.groups.assignment',
        rows: ['generateSeparateDocumentsForEachAssignee'],
      },
      {
        title: 'catalogs.autoRepeat.groups.notification',
        fold: true,
        rows: ['notifyByEmail', 'recipients', 'subject', 'message'],
      },
    ],
    defaultSort: '-createdAt',
    todayFields: ['startDate'],
    fromParams: ['referenceDoctype', 'referenceDocument'],
    createAs: 'drawer',
    drawer: 'record',
  },
  // subscription_plan.json: the name, the currency and item, how the price is found, the billing cycle.
  subscriptionPlan: {
    key: 'subscriptionPlan',
    noOwner: true,
    hideCode: true,
    icon: PackageOpen,
    columns: [
      { field: 'name' },
      { field: 'item' },
      { field: 'currency' },
      { field: 'cost' },
      { field: 'billingInterval', keep: true },
      { field: 'billingIntervalCount' },
    ],
    hidden: ['priceDetermination', 'priceList', 'costCenter'],
    filters: ['priceDetermination', 'billingInterval', 'item', 'currency'],
    card: ['item', 'cost'],
    money: ['cost'],
    // subscription_plan.json: `currency` is a Link to Currency; the cost is a Currency field of that currency.
    currencyFields: ['currency'],
    amountCurrency: 'currency',
    depends: {
      cost: {
        field: 'priceDetermination',
        oneOf: ['fixedRate', 'monthlyRate'],
      },
      priceList: { field: 'priceDetermination', oneOf: ['basedOnPriceList'] },
    },
    mandatory: {
      priceList: { field: 'priceDetermination', oneOf: ['basedOnPriceList'] },
    },
    form: [
      { rows: ['name', 'currency', 'item'] },
      { rows: ['priceDetermination', 'cost', 'priceList'] },
      { rows: ['billingInterval', 'billingIntervalCount'] },
      {
        title: 'catalogs.subscriptionPlan.groups.dimensions',
        fold: true,
        rows: ['costCenter'],
      },
    ],
    defaults: { currency: 'VND' },
    createAs: 'drawer',
    drawer: 'record',
  },
  // subscription.json: the party, the period, the plans, the tax template and the discount. The status, the cancel date and the
  // two periods are the server's (they show in the record's summary and its billing block).
  subscription: {
    key: 'subscription',
    noOwner: true,
    icon: CalendarSync,
    columns: [
      { field: 'party' },
      { field: 'subscriptionStatus', keep: true },
      { field: 'nextBillingPeriodStart' },
      { field: 'startDate' },
    ],
    hidden: ['endDate', 'partyType', 'generateInvoiceAt'],
    filters: [
      'partyType',
      'subscriptionStatus',
      'startDate',
      'endDate',
      'nextBillingPeriodStart',
    ],
    card: ['party', 'nextBillingPeriodStart'],
    depends: {
      trialPeriodEnd: { field: 'trialPeriodStart', filled: true },
      numberOfDays: { field: 'generateInvoiceAt', oneOf: ['daysBefore'] },
      salesTaxTemplate: { field: 'partyType', oneOf: ['customer'] },
      purchaseTaxTemplate: { field: 'partyType', oneOf: ['supplier'] },
    },
    mandatory: {
      numberOfDays: { field: 'generateInvoiceAt', oneOf: ['daysBefore'] },
    },
    days: ['daysUntilDue', 'numberOfDays'],
    money: ['additionalDiscountAmount'],
    percent: ['additionalDiscountPercentage'],
    form: [
      { rows: ['partyType', 'party'] },
      {
        title: 'catalogs.subscription.groups.period',
        rows: [
          'startDate',
          'endDate',
          'trialPeriodStart',
          'trialPeriodEnd',
          'generateInvoiceAt',
          'numberOfDays',
          'daysUntilDue',
          'followCalendarMonths',
          'generateNewInvoicesPastDueDate',
          'submitInvoice',
          'cancelAtPeriodEnd',
        ],
      },
      {
        title: 'catalogs.subscription.groups.tax',
        fold: true,
        rows: ['salesTaxTemplate', 'purchaseTaxTemplate'],
      },
      {
        title: 'catalogs.subscription.groups.discount',
        fold: true,
        rows: [
          'applyAdditionalDiscount',
          'additionalDiscountPercentage',
          'additionalDiscountAmount',
        ],
      },
      {
        title: 'catalogs.subscription.groups.dimensions',
        fold: true,
        rows: ['costCenter'],
      },
    ],
    defaultSort: '-createdAt',
    createAs: 'drawer',
    drawer: 'record',
  },
};

/** Each catalog's icon, also for those not switched on yet (a picker or a usage may name them). */
/**
 * The catalogs ERPNext names by a field of its own (`autoname: field:…`, the owner's order of 2026-11-30): the record's code is that
 * name (`server/documents/naming.ts`), so no "Mã" column, no code box and no code line above the name. A customer, a supplier and an
 * item take their code from the numbering page and keep it.
 */
const NAMED_BY_NAME: readonly CatalogKey[] = [
  'buyingPlace',
  'uom',
  'itemGroup',
  'itemAttribute',
  'warehouse',
  'territory',
  'priceList',
  'customerGroup',
  'supplierGroup',
  'paymentTerm',
  'paymentTermsTemplate',
  'accountingPeriod',
  'fiscalYear',
  'bank',
  'bankAccountType',
  'bankAccountSubtype',
  'modeOfPayment',
  'salesTaxesAndChargesTemplate',
  'purchaseTaxesAndChargesTemplate',
  'itemTaxTemplate',
  'taxCategory',
  'assetCategory',
  'maintenanceTeam',
  'location',
  'assetShiftFactor',
  'bankTransactionRule',
  'currency',
  'financeBook',
  'financialReportTemplate',
  'accountCategory',
  'language',
  'country',
  'marketSegment',
  'industryType',
  'uomCategory',
  'serialNo',
  'qualityInspectionParameterGroup',
  'qualityInspectionParameter',
  'qualityInspectionTemplate',
  'letterHead',
  'printHeading',
  'termsAndConditions',
];
for (const key of NAMED_BY_NAME) {
  const config = CATALOG_CONFIGS[key];
  if (config && !config.hideCode)
    CATALOG_CONFIGS[key] = { ...config, hideCode: true };
}

/**
 * Catalogs whose ERPNext doctype has no `disabled`/`enabled` box: no "Ngừng dùng" (mirror of `NO_DISABLE_FLAG` in
 * server/catalogs/types.ts, which refuses it on the server too).
 */
const NO_DISABLE_FLAG: ReadonlySet<string> = new Set([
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
  'serialNo',
  'qualityInspectionParameterGroup',
  'qualityInspectionParameter',
  'qualityInspectionTemplate',
  'printHeading',
]);
export const canDisableCatalog = (key: string): boolean =>
  !NO_DISABLE_FLAG.has(key);

export const CATALOG_ICONS: Readonly<Record<CatalogKey, LucideIcon>> = {
  uom: Ruler,
  itemGroup: Shapes,
  itemAttribute: SlidersHorizontal,
  warehouse: MapPinHouse,
  customerGroup: UsersRound,
  territory: MapPinned,
  item: Package,
  priceList: Tags,
  customer: Contact,
  account: BookOpenText,
  costCenter: Landmark,
  fiscalYear: CalendarRange,
  financialNote: NotebookText,
  accountingPeriod: CalendarX2,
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
  project: FolderKanban,
  accountingDimension: Layers,
  accountingDimensionFilter: ListFilter,
  taxCategory: BadgePercent,
  taxRule: Scale,
  dunningType: MailWarning,
  bankAccountType: Shapes,
  bankAccountSubtype: Tags,
  bankAccountBalance: Scale,
  bankTransactionRule: ListFilter,
  journalEntryTemplate: LayoutTemplate,
  autoRepeat: Repeat,
  subscriptionPlan: PackageOpen,
  subscription: CalendarSync,
  accountCategory: Tags,
  currency: Coins,
  currencyExchange: ArrowLeftRight,
  financeBook: BookMarked,
  financialReportTemplate: LayoutTemplate,
  location: MapPin,
  buyingPlace: MapPin,
  assetShiftFactor: Timer,
  assetCategory: Boxes,
  maintenanceTeam: HardHat,
  assetMaintenance: Wrench,
  language: Languages,
  country: Globe,
  marketSegment: ChartPie,
  taxIndustryGroup: Percent,
  businessLocation: MapPin,
  industryType: Factory,
  uomCategory: Ruler,
  batch: Boxes,
  serialNo: Hash,
  qualityInspectionParameterGroup: Layers,
  qualityInspectionParameter: ListChecks,
  qualityInspectionTemplate: FlaskConical,
  letterHead: Stamp,
  printHeading: Heading,
  termsAndConditions: ScrollText,
  operation: Workflow,
  routing: Waypoints,
  workstation: Cog,
};

/** The subsystem a catalog's data belongs to (server/catalogs/types.ts). */
export const CATALOG_SUBSYSTEM: Readonly<Record<CatalogKey, CatalogModuleKey>> =
  {
    uom: 'stock',
    itemGroup: 'stock',
    itemAttribute: 'stock',
    warehouse: 'stock',
    item: 'stock',
    customerGroup: 'sales',
    territory: 'sales',
    priceList: 'sales',
    customer: 'sales',
    account: 'accounting',
    costCenter: 'accounting',
    fiscalYear: 'accounting',
    financialNote: 'accounting',
    accountingPeriod: 'accounting',
    paymentTerm: 'accounting',
    paymentTermsTemplate: 'accounting',
    supplierGroup: 'purchasing',
    buyingPlace: 'purchasing',
    supplier: 'purchasing',
    bank: 'accounting',
    bankAccount: 'accounting',
    modeOfPayment: 'accounting',
    salesTaxesAndChargesTemplate: 'accounting',
    purchaseTaxesAndChargesTemplate: 'accounting',
    itemTaxTemplate: 'accounting',
    project: 'accounting',
    accountingDimension: 'accounting',
    accountingDimensionFilter: 'accounting',
    taxCategory: 'accounting',
    taxRule: 'accounting',
    dunningType: 'accounting',
    bankAccountType: 'accounting',
    bankAccountSubtype: 'accounting',
    bankAccountBalance: 'accounting',
    bankTransactionRule: 'accounting',
    journalEntryTemplate: 'accounting',
    autoRepeat: 'accounting',
    subscriptionPlan: 'accounting',
    subscription: 'accounting',
    accountCategory: 'accounting',
    currency: 'accounting',
    currencyExchange: 'accounting',
    financeBook: 'accounting',
    financialReportTemplate: 'accounting',
    location: 'accounting',
    assetShiftFactor: 'accounting',
    assetCategory: 'accounting',
    maintenanceTeam: 'accounting',
    assetMaintenance: 'accounting',
    language: 'accounting',
    country: 'accounting',
    marketSegment: 'sales',
    taxIndustryGroup: 'sales',
    businessLocation: 'sales',
    industryType: 'sales',
    uomCategory: 'stock',
    batch: 'stock',
    serialNo: 'stock',
    qualityInspectionParameterGroup: 'stock',
    qualityInspectionParameter: 'stock',
    qualityInspectionTemplate: 'stock',
    letterHead: 'accounting',
    printHeading: 'accounting',
    termsAndConditions: 'accounting',
    operation: 'manufacturing',
    routing: 'manufacturing',
    workstation: 'manufacturing',
  };
