import {
  Boxes,
  Calculator,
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
export type SettingKind = 'choice' | 'digits' | 'switch' | 'link';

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
    rows: [
      { name: 'suppMasterName', kind: 'choice', options: ['name', 'series'] },
      {
        name: 'supplierGroup',
        kind: 'link',
        source: 'documents/supplier/options/supplierGroup',
      },
      {
        name: 'buyingPriceList',
        kind: 'link',
        source: 'documents/supplier/options/defaultPriceList',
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
