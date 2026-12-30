import type { ComponentType, ReactNode } from 'react';

import { VariantsTab } from '../stock/variants/variants-tab.js';
import { ItemLotsTab, ItemSerialsTab } from '../stock/trace/item-tabs.js';
import { ItemQualityTab } from '../stock/quality/item-tab.js';
import { SerialHistoryTab } from '../stock/trace/serial-history-tab.js';
import {
  useAttributeHead,
  useAttributeSummary,
} from '../stock/variants/attribute-usage.js';
import { ItemActions } from '../stock/item-actions.js';
import { BarcodeNote, BarcodeProblems } from '../stock/barcode-note.js';
import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import type {
  RecordPageContextValue,
  RecordSummaryItem,
} from '#components/record-page/context';
import type { RecordTab } from '#components/record-page/record-page';
import type { RecordPageBundle } from '#components/record-page/model';

import type { LineRules } from './conditions.js';
import type { LineHints } from './lines-editor.js';
import type { CatalogKey } from './config.js';
import { useCustomerSummary } from './customer-summary.js';
import type { CatalogDraft, LineDraft } from './form-model.js';
import { AccountActions } from '../accounting/accounts/account-actions.js';
import { ItemImage } from './item-image.js';
import {
  AUTO_REPEAT_TABS,
  AutoRepeatLead,
  useAutoRepeatSummary,
} from '../accounting/recurring/auto-repeat-parts.js';
import {
  SUBSCRIPTION_TABS,
  SubscriptionActions,
  useSubscriptionSummary,
} from '../accounting/recurring/subscription-parts.js';
import {
  FINANCIAL_NOTE_TABS,
  useNoteSummary,
} from '../accounting/notes/note-tab.js';
import { createElement } from 'react';
import { WarehouseChildrenTab } from '../stock/warehouse-children-tab.js';
import { WarehouseStockTab } from '../stock/warehouse-stock-tab.js';
import { useWarehouseHead } from '../stock/warehouse-head.js';
import {
  supplierTabs,
  useSupplierHead,
  useSupplierSummary,
} from '../purchasing/supplier/parts.js';
import { SupplierActions } from '../purchasing/supplier/actions.js';
import { RoutingLines } from '../manufacturing/routing-lines.js';
import { useOperationHead, useWorkstationHead } from '../manufacturing/workstation-parts.js';
import { StationWork } from '../manufacturing/short/station-work.js';
import { StationMachine } from '../manufacturing/short/machine.js';
import { useWarehouseSummary } from '../stock/warehouse-summary.js';
import { UomConversions } from './uom-conversions.js';
import { ItemStockTab } from '../stock/item-stock-tab.js';
import { useItemHead } from '../stock/item-head.js';
import {
  useItemSideFields,
  useItemStockSummary,
} from '../stock/item-summary.js';
import type { CatalogPlace } from './modules.js';
import {
  ITEM_DEFAULTS_SPEC,
  ITEM_REORDERS_SPEC,
  ITEM_BARCODES_SPEC,
  ITEM_VARIANT_ATTRIBUTES_SPEC,
  ITEM_ATTRIBUTE_VALUES_SPEC,
  TAX_INDUSTRY_RATES_SPEC,
  QUALITY_TEMPLATE_PARAMETERS_SPEC,
  ITEM_TAX_SPEC,
  ITEM_TAXES_SPEC,
  ITEM_UOMS_SPEC,
  CREDIT_LIMIT_SPEC,
  PAYABLE_ACCOUNTS_SPEC,
  RECEIVABLE_ACCOUNTS_SPEC,
  MODE_ACCOUNT_SPEC,
  PURCHASE_TAXES_SPEC,
  SALES_TAXES_SPEC,
  TERMS_SPEC,
  LETTER_SPEC,
  TERM_SCHEDULE_SPEC,
  REPEAT_ASSIGNEES_SPEC,
  REPEAT_DAYS_SPEC,
  SUBSCRIPTION_PLANS_SPEC,
  TEMPLATE_ACCOUNTS_SPEC,
  RULE_ACCOUNTS_SPEC,
  RULE_CONDITIONS_SPEC,
  linesFor,
} from './line-specs.js';
import {
  MAINTENANCE_TASKS_SPEC,
  TEAM_MEMBERS_SPEC,
} from './maintenance-lines.js';
import {
  CATEGORY_ACCOUNTS_SPEC,
  CATEGORY_BOOKS_SPEC,
} from '../accounting/assets/books.js';
import { PeriodClosedLines } from './period-lines.js';
import {
  DimensionDefaultsLines,
  DimensionFilterLines,
} from './dimension-lines.js';
import { PriceLinesEditor } from './price-lines.js';
import { TemplateRowLines } from './template-rows.js';
import { LetterHeadPreview, TermsPreview } from './print-previews.js';
import {
  dtvCustomerTabs,
  dtvItemTabs,
} from '../../project/dtvina/catalog-parts.js';

export interface CatalogLinesProps {
  readonly place: CatalogPlace;
  /** The line table as the type describes it. */
  readonly line: DocumentTypeDescription['lines'][number];
  readonly rows: readonly LineDraft[];
  /** Left out, the lines are read only. */
  readonly onChange?: (rows: readonly LineDraft[]) => void;
  /** Translated problems by field path (`lines.<key>.<index on screen>.<field>`). */
  readonly problems: Readonly<Record<string, string>>;
  /** The names of the records the saved lines point to. */
  readonly refs?: CatalogRefs;
  /** The rules of the table's cells (`CatalogConfig.lineRules`). */
  readonly rules?: LineRules;
  /** The record's own values, which a rule of a cell may look at. */
  readonly parent?: Readonly<Record<string, string>>;
  /** What an empty cell takes from the group or the company, and the cells left out for now. */
  readonly hints?: LineHints;
  /** The table is the first tab, which names and counts it: no heading of its own (`CatalogConfig.mainLines`). */
  readonly hideHeading?: boolean;
}

/** What one catalog adds to the shared screens beyond its configuration (`config.ts`). */
export interface CatalogParts {
  /** A line table, drawn after the fields in the record's "Thông tin" tab and in the add form, with its heading. */
  readonly Lines?: ComponentType<CatalogLinesProps>;
  /** Drawn above the fields of an existing record's "Thông tin" tab (an item's picture). */
  readonly Lead?: ComponentType<{
    readonly recordId: string;
    readonly name: string;
    /** The record as the server holds it (an auto repeat's last error). */
    readonly record?: Readonly<Record<string, unknown>>;
    /** The viewer may change this record. */
    readonly editable?: boolean;
  }>;
  /** Tabs after "Thông tin" and before "Nhật ký" (an auto repeat's schedule and runs, a subscription's invoices). */
  readonly tabs?: (t: (key: string) => string) => readonly RecordTab[];
  /**
   * Buttons of the record's own actions in the drawer head (a subscription's "Huỷ thuê bao"), drawn before "Sửa" while the
   * record is read. They act on the saved record, so they show only to someone who may change it.
   */
  readonly Actions?: ComponentType<{ readonly page: RecordPageContextValue }>;
  /** Under the fields of a saved record: rows of its own that are saved one by one (a unit's conversions). */
  /** Drawn above the line table that has a tab of its own: what a refused save says about its rows. */
  readonly LineTabTop?: Readonly<
    Record<
      string,
      ComponentType<{ readonly problems?: Readonly<Record<string, string>> }>
    >
  >;
  /** Drawn under the line table that has a tab of its own (`CatalogConfig.lineTabs`), by the table's key. */
  readonly LineTabNote?: Readonly<
    Record<
      string,
      ComponentType<{
        readonly draft: {
          readonly values: Readonly<Record<string, string>>;
          readonly lines: Readonly<Record<string, readonly LineDraft[]>>;
        };
        readonly refs?: CatalogRefs;
      }>
    >
  >;
  readonly Extra?: ComponentType<{
    readonly recordId: string;
    /** May the reader change the record. */
    readonly editable: boolean;
  }>;
  /** Under the fields, live while the form is typed in: the page as it will read (a letter head, the terms). */
  readonly Preview?: ComponentType<{ readonly draft: CatalogDraft }>;
  /**
   * What the stock part adds to the record drawer's head (application change, docs/design/kho-ui.md mục 6 và 7): a chip, the line under
   * the code, and the numbers of tabs that count something. A hook, so it may read the panel of the record.
   */
  readonly useHead?: (bundle: RecordPageBundle | undefined) => CatalogHead;
  /**
   * Owner rule 12-13 (no edit-mode gate): the record's fields are live for anyone who may change it, with no "Sửa" button; the save bar
   * stands up after the first change. Off for every other catalog, which keeps the read drawer and its "Sửa" (application change).
   */
  readonly liveEdit?: boolean;
  /** The record's drawer is as wide as a voucher's. */
  readonly wide?: boolean;
  /** `Actions` are the record's main steps: they stand after "…", outermost. */
  readonly actionsLast?: boolean;
  /** The fields the side column has a box for: the form beside it leaves them out. A hook, called like `useSummary`. */
  readonly useSideFields?: (
    bundle: RecordPageBundle | undefined,
  ) => readonly string[];
  /** The figures of the record drawer's "Tóm tắt"; a hook, so it may read more. */
  readonly useSummary?: (
    bundle: RecordPageBundle | undefined,
    place: CatalogPlace,
  ) => readonly RecordSummaryItem[];
}

export interface CatalogHead {
  /** A chip after the name ("Đang dùng"). */
  readonly badge?: ReactNode;
  /** The muted line under the code, and the facts row under it. */
  readonly purpose?: ReactNode;
  /** The count of a part tab, by the tab's value. */
  readonly counts?: Readonly<Record<string, number>>;
  /** Why "Ngừng dùng" and Xoá cannot be used now (stock is still held): the menu keeps them, disabled, with the reason. */
  readonly deactivateBlocked?: string;
  readonly deleteBlocked?: string;
  /** Tabs of the part that this record does not have (the "Kho con" tab of a warehouse that is not a group). */
  readonly hiddenTabs?: readonly string[];
  /** The tab the record opens on, when it is not "Thông tin" (a variant opens on its stock). */
  readonly firstTab?: string;
}

/** Only the lazy pages import this, so a catalog's components stay out of the startup bundle. */
export const CATALOG_PARTS: Partial<Record<CatalogKey, CatalogParts>> = {
  uom: { Extra: UomConversions, liveEdit: true },
  // The operations of a routing: the table of a BOM's operations (`manufacturing/operation-lines.tsx`).
  routing: { Lines: RoutingLines, liveEdit: true },
  operation: {
    wide: true,
    useHead: useOperationHead,
    tabs: (t) => [
      {
        value: 'work',
        label: t('manufacturingShort.stationWork.operationTab'),
        content: (page) => createElement(StationWork, { page, by: 'operationId' }),
      },
    ],
  },
  workstation: {
    wide: true,
    liveEdit: true,
    useHead: useWorkstationHead,
    tabs: (t) => [
      {
        value: 'work',
        label: t('manufacturingShort.stationWork.tab'),
        content: (page) => createElement(StationWork, { page }),
      },
    ],
    // The machine of the station and the work on it (a project of short forms with assets).
    Extra: StationMachine,
  },
  warehouse: {
    liveEdit: true,
    useSummary: (bundle) => useWarehouseSummary(bundle),
    useHead: useWarehouseHead,
    tabs: (t) => [
      {
        value: 'stock',
        label: t('stockUi.warehouse.tab'),
        content: (page) => createElement(WarehouseStockTab, { page }),
      },
      {
        value: 'children',
        label: t('stockUi.warehouse.childrenTab'),
        content: (page) => createElement(WarehouseChildrenTab, { page }),
      },
    ],
  },
  item: {
    liveEdit: true,
    Lead: ItemImage,
    useSummary: useItemStockSummary,
    useSideFields: useItemSideFields,
    useHead: useItemHead,
    Actions: ItemActions,
    LineTabNote: { barcodes: BarcodeNote },
    LineTabTop: { barcodes: BarcodeProblems },
    tabs: (t) => [
      {
        value: 'stock',
        label: t('stockUi.item.tab'),
        content: (page) => createElement(ItemStockTab, { page }),
      },
      // K57a: drawn for a template only (`useItemHead` hides it for the rest and with the switch off).
      {
        value: 'variants',
        label: t('k57.variants.tab'),
        content: (page) => createElement(VariantsTab, { page }),
      },
      // K57b: the lots and the serials of an item (drawn only for an item that keeps them, with the switch on).
      {
        value: 'lots',
        label: t('k57b.lots.tab'),
        content: (page) => createElement(ItemLotsTab, { page }),
      },
      {
        value: 'serials',
        label: t('k57b.serialsTab.tab'),
        content: (page) => createElement(ItemSerialsTab, { page }),
      },
      // K57c: the quality inspections of an item (hidden with the switch off, see `useItemHead`).
      {
        value: 'quality',
        label: t('stockQuality.itemTab.tab'),
        content: (page) => createElement(ItemQualityTab, { page }),
      },
      // Project edition: dtvina, the tabs of our own.
      ...dtvItemTabs(t),
    ],
    Lines: linesFor('item', {
      uoms: ITEM_UOMS_SPEC,
      itemDefaults: ITEM_DEFAULTS_SPEC,
      taxes: ITEM_TAXES_SPEC,
      itemReorders: ITEM_REORDERS_SPEC,
      barcodes: ITEM_BARCODES_SPEC,
      variantAttributes: ITEM_VARIANT_ATTRIBUTES_SPEC,
    }),
  },
  // K57b: the history of a serial number, its own tab (a serial has no other lines).
  serialNo: {
    tabs: (t) => [
      {
        value: 'history',
        label: t('k57b.serialHistory.tab'),
        content: (page) => createElement(SerialHistoryTab, { page }),
      },
    ],
  },
  itemAttribute: {
    // No "Sửa" gate (owner rule 12-13), as the mock bien-the.html shows the attribute.
    liveEdit: true,
    useHead: useAttributeHead,
    useSummary: (bundle) => useAttributeSummary(bundle),
    Lines: linesFor('itemAttribute', { values: ITEM_ATTRIBUTE_VALUES_SPEC }),
  },
  // Bán hàng đợt 6: the rates of a tax industry group by the day they apply from; no "Sửa" gate (owner rule 12-13).
  taxIndustryGroup: {
    liveEdit: true,
    Lines: linesFor('taxIndustryGroup', { rates: TAX_INDUSTRY_RATES_SPEC }),
  },
  qualityInspectionTemplate: {
    Lines: linesFor('qualityInspectionTemplate', {
      parameters: QUALITY_TEMPLATE_PARAMETERS_SPEC,
    }),
  },
  itemGroup: {
    Lines: linesFor('itemGroup', {
      itemGroupDefaults: ITEM_DEFAULTS_SPEC,
      taxes: ITEM_TAXES_SPEC,
    }),
  },
  customerGroup: {
    Lines: linesFor('customerGroup', {
      accounts: RECEIVABLE_ACCOUNTS_SPEC,
      creditLimits: CREDIT_LIMIT_SPEC,
    }),
  },
  supplier: {
    Lines: linesFor('supplier', { accounts: PAYABLE_ACCOUNTS_SPEC }),
    tabs: supplierTabs,
    // No "Sửa" (owner rule 12-13), and as wide as the vouchers opened from it (mock).
    liveEdit: true,
    wide: true,
    Actions: SupplierActions,
    actionsLast: true,
    useSummary: useSupplierSummary,
    useHead: useSupplierHead,
  },
  supplierGroup: {
    Lines: linesFor('supplierGroup', { accounts: PAYABLE_ACCOUNTS_SPEC }),
  },
  // No summary: the count of lines is the heading of its own section, so "Số dòng giá" would say it twice (R4-4).
  priceList: { Lines: PriceLinesEditor },
  customer: {
    // Project edition: dtvina, the tabs of our own.
    tabs: dtvCustomerTabs,
    useSummary: useCustomerSummary,
    Lines: linesFor('customer', {
      accounts: RECEIVABLE_ACCOUNTS_SPEC,
      creditLimits: CREDIT_LIMIT_SPEC,
    }),
  },
  paymentTermsTemplate: {
    Lines: linesFor('paymentTermsTemplate', TERMS_SPEC),
  },
  assetCategory: {
    Lines: linesFor('assetCategory', {
      financeBooks: CATEGORY_BOOKS_SPEC,
      accounts: CATEGORY_ACCOUNTS_SPEC,
    }),
  },
  maintenanceTeam: {
    Lines: linesFor('maintenanceTeam', { members: TEAM_MEMBERS_SPEC }),
  },
  assetMaintenance: {
    Lines: linesFor('assetMaintenance', { tasks: MAINTENANCE_TASKS_SPEC }),
  },
  dunningType: {
    Lines: linesFor('dunningType', { dunningLetterText: LETTER_SPEC }),
  },
  journalEntryTemplate: {
    Lines: linesFor('journalEntryTemplate', {
      accounts: TEMPLATE_ACCOUNTS_SPEC,
    }),
  },
  autoRepeat: {
    // auto_repeat.json: the days table has `depends_on: eval:doc.frequency=='Weekly'`.
    Lines: linesFor(
      'autoRepeat',
      { repeatOnDays: REPEAT_DAYS_SPEC, assignee: REPEAT_ASSIGNEES_SPEC },
      (key, head) => key !== 'repeatOnDays' || head?.frequency === 'weekly',
    ),
    Lead: AutoRepeatLead,
    tabs: AUTO_REPEAT_TABS,
    useSummary: useAutoRepeatSummary,
  },
  financialNote: { tabs: FINANCIAL_NOTE_TABS, useSummary: useNoteSummary },
  subscriptionPlan: {},
  subscription: {
    Lines: linesFor('subscription', { plans: SUBSCRIPTION_PLANS_SPEC }),
    tabs: SUBSCRIPTION_TABS,
    Actions: SubscriptionActions,
    useSummary: useSubscriptionSummary,
  },
  bankTransactionRule: {
    Lines: linesFor('bankTransactionRule', {
      descriptionRules: RULE_CONDITIONS_SPEC,
      accounts: RULE_ACCOUNTS_SPEC,
    }),
  },
  accountingPeriod: { Lines: PeriodClosedLines },
  accountingDimension: { Lines: DimensionDefaultsLines },
  accountingDimensionFilter: { Lines: DimensionFilterLines },
  modeOfPayment: { Lines: linesFor('modeOfPayment', MODE_ACCOUNT_SPEC) },
  salesTaxesAndChargesTemplate: {
    Lines: linesFor('salesTaxesAndChargesTemplate', SALES_TAXES_SPEC),
  },
  purchaseTaxesAndChargesTemplate: {
    Lines: linesFor('purchaseTaxesAndChargesTemplate', PURCHASE_TAXES_SPEC),
  },
  itemTaxTemplate: { Lines: linesFor('itemTaxTemplate', ITEM_TAX_SPEC) },
  // account.js: the Actions menu (merge, update name / number, convert to or from a group).
  account: {
    Actions: AccountActions,
    Lines: linesFor('account', { termSchedule: TERM_SCHEDULE_SPEC }),
  },
  accountCategory: {},
  letterHead: { Preview: LetterHeadPreview },
  termsAndConditions: { Preview: TermsPreview },
  // The rows of a report template, with "Kiểm trước" and "Xem trước" over them.
  financialReportTemplate: { Lines: TemplateRowLines },
};
