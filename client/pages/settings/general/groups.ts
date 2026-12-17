import {
  Boxes,
  Calculator,
  PackageCheck,
  ShoppingBasket,
  Store,
  Tags,
  ShoppingBag,
  ShoppingCart,
  type LucideIcon,
} from 'lucide-react';

import type { Tone } from '#components/tone';

/**
 * The four settings pages of ERPNext/Frappe that erp2 has a feature for (docs/design/catalogs.md, "Cài đặt"); one list feeds the pages,
 * the routes and the tests. A row is the field of the same name in `server/settings/erp-settings.ts`:
 * `choice` is a Select of Frappe (its options are the keys under `generalSettings.<group>.<row>.options`), `digits` a Select of whole
 * numbers with an empty choice, `switch` a Check, `link` a Link to a catalog, read from the options endpoint of a field that names it.
 */
/**
 * `segmented`: two or three short choices side by side; `percent`: a share from 0 to 100; `role`: a role of the
 * application, or none; `priceCheck`: the two settings "compare the price" and "what then" as one choice of three.
 */
export type SettingKind =
  | 'choice'
  | 'digits'
  | 'switch'
  | 'link'
  | 'segmented'
  | 'percent'
  | 'role'
  | 'priceCheck';

export interface SettingRowDefinition {
  readonly name: string;
  readonly kind: SettingKind;
  /** `choice`: the option keys, in the order Frappe lists them. */
  readonly options?: readonly string[];
  /** `digits`: the smallest number offered. */
  readonly from?: number;
  /** `link`: the options endpoint of a field that names the catalog (`documents/customer/options/customerGroup`). */
  readonly source?: string;
  readonly icon?: LucideIcon;
  readonly tone?: Tone;
  /** Its label (and its options) already say it all: no line under the label. */
  readonly plain?: boolean;
}

export type SettingGroupKey = 'system' | 'selling' | 'buying' | 'stock';

export interface SettingGroupDefinition {
  readonly key: SettingGroupKey;
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly rows: readonly SettingRowDefinition[];
  /**
   * A field of the company shown after the group's rows, read and saved at `accounting/company`
   * (docs/design/thiet-lap-cong-ty.md, 4): the terms a new invoice takes.
   */
  readonly companyRow?: string;
  /** Cards the page draws the rows in, by row name; a page without them is one card. The company row ends the last. */
  readonly sections?: readonly SettingSection[];
}

export interface SettingSection {
  readonly key: string;
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly rows: readonly string[];
}

/** `number_format` of Frappe (`frappe/utils/number_format.py`), by the keys the books store. */
export const NUMBER_FORMAT_OPTIONS = [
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

export const SETTING_GROUPS: readonly SettingGroupDefinition[] = [
  {
    key: 'system',
    icon: Calculator,
    tone: 'blue',
    rows: [
      {
        name: 'roundingMethod',
        kind: 'choice',
        options: ['bankers', 'commercial'],
      },
      { name: 'numberFormat', kind: 'choice', options: NUMBER_FORMAT_OPTIONS },
      { name: 'useNumberFormatFromCurrency', kind: 'switch' },
      { name: 'currencyPrecision', kind: 'digits', from: 0 },
      { name: 'floatPrecision', kind: 'digits', from: 2 },
    ],
  },
  {
    key: 'selling',
    icon: ShoppingBag,
    tone: 'orange',
    companyRow: 'defaultSellingTerms',
    rows: [
      { name: 'custMasterName', kind: 'choice', options: ['name', 'series'] },
      {
        name: 'customerGroup',
        kind: 'link',
        source: 'documents/customer/options/customerGroup',
      },
      {
        name: 'territory',
        kind: 'link',
        source: 'documents/customer/options/territory',
      },
      {
        name: 'sellingPriceList',
        kind: 'link',
        source: 'documents/customer/options/defaultPriceList',
      },
    ],
  },
  {
    key: 'buying',
    icon: ShoppingCart,
    tone: 'violet',
    companyRow: 'defaultBuyingTerms',
    sections: [
      {
        key: 'required',
        icon: ShoppingBasket,
        tone: 'blue',
        rows: ['poRequired', 'prRequired', 'checkSupplierInvoiceUniqueness'],
      },
      {
        key: 'price',
        icon: Tags,
        tone: 'amber',
        rows: [
          'maintainSameRate',
          'overrideRateRole',
          'autoFillLastRate',
          'buyingPriceList',
        ],
      },
      {
        key: 'over',
        icon: PackageCheck,
        tone: 'green',
        rows: [
          'overReceiptAllowance',
          'overReceiptRole',
          'overBillingAllowance',
          'allowMultipleItems',
        ],
      },
      {
        key: 'supplier',
        icon: Store,
        tone: 'violet',
        rows: ['suppMasterName', 'supplierGroup'],
      },
    ],
    rows: [
      { name: 'poRequired', kind: 'switch' },
      { name: 'prRequired', kind: 'switch' },
      { name: 'checkSupplierInvoiceUniqueness', kind: 'switch', plain: true },
      { name: 'maintainSameRate', kind: 'priceCheck', plain: true },
      { name: 'overrideRateRole', kind: 'role', plain: true },
      { name: 'autoFillLastRate', kind: 'switch', plain: true },
      {
        name: 'buyingPriceList',
        kind: 'link',
        source: 'documents/supplier/options/defaultPriceList',
        plain: true,
      },
      { name: 'overReceiptAllowance', kind: 'percent' },
      { name: 'overReceiptRole', kind: 'role', plain: true },
      { name: 'overBillingAllowance', kind: 'percent', plain: true },
      { name: 'allowMultipleItems', kind: 'switch', plain: true },
      {
        name: 'suppMasterName',
        kind: 'segmented',
        options: ['name', 'series'],
        plain: true,
      },
      {
        name: 'supplierGroup',
        kind: 'link',
        source: 'documents/supplier/options/supplierGroup',
        plain: true,
      },
    ],
  },
  {
    key: 'stock',
    icon: Boxes,
    tone: 'teal',
    rows: [
      {
        name: 'itemNamingBy',
        kind: 'choice',
        options: ['code', 'series'],
        plain: true,
      },
      {
        name: 'itemGroup',
        kind: 'link',
        source: 'documents/item/options/itemGroup',
        plain: true,
      },
      {
        name: 'stockUom',
        kind: 'link',
        source: 'documents/item/options/uom',
        plain: true,
      },
    ],
  },
];
