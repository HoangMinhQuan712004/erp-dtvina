import type { FilterCondition } from '#components/data-table';
import type { QuickTab } from '#components/list-toolbar';

import { CATALOG_CONFIGS, type CatalogKey } from './config.js';

/**
 * What the list of a catalog asks of the shared list toolbar (docs/design/accounting-ui.md, "Làm lại 4", "Danh sách danh
 * mục"). Kept apart from `config.ts` (which says what a catalog *is*) because it is about how the list is *read*.
 *
 * - `tabs`: the one field people read this catalog by, as quick tabs (an item is goods or a service, a bank account is the
 *   company's or a partner's). A catalog with no such field has no tab row: none is added to make up a set. A tab is not a
 *   condition, so it never shows as a chip.
 * - `common`: ERPNext's "in_standard_filter" fields, which the Filter popover lists first under "Hay dùng". They replace the
 *   always-visible boxes (`quickFilters`) the list used to carry: the same condition, one place to set it.
 */
export interface CatalogListOptions {
  readonly tabs?: {
    readonly field: string;
    /** One tab per value after "Tất cả"; a yes/no field names `true` and `false`. */
    readonly values: readonly (string | boolean)[];
  };
  readonly common?: readonly string[];
}

/** ERPNext: item.json `item_group`; customer.json `customer_group`, `territory`; supplier.json `supplier_group`; account.json `root_type`, `account_type`; bank_account.json `account_name` (our search) and the bank. */
export const CATALOG_LIST_OPTIONS: Partial<
  Record<CatalogKey, CatalogListOptions>
> = {
  item: {
    tabs: { field: 'itemType', values: ['goods', 'service'] },
    common: ['itemGroup'],
  },
  customer: {
    tabs: { field: 'customerType', values: ['company', 'individual'] },
  },
  supplier: {
    tabs: { field: 'supplierType', values: ['company', 'individual'] },
  },
  bankAccount: {
    tabs: { field: 'isCompanyAccount', values: [true, false] },
  },
  account: { common: ['rootType', 'accountType'] },
};

/**
 * The fields the Filter popover lists first: the list's own, then the catalog's former always-visible boxes
 * (`quickFilters` of `config.ts`, kept as data, so the customer's group and territory stay one click away).
 */
export function commonFieldsOf(key: CatalogKey): readonly string[] {
  const own = CATALOG_LIST_OPTIONS[key]?.common ?? [];
  const boxes = CATALOG_CONFIGS[key]?.quickFilters ?? [];
  return [...own, ...boxes.filter((field) => !own.includes(field))];
}

/**
 * The quick tabs of a catalog, "Tất cả" first, or undefined for a catalog with none. `label` words each tab from the
 * catalog's key and the value (`catalogList.tabs.<catalog>.<value>`).
 */
export function quickTabsOf(
  key: CatalogKey,
  label: (path: string) => string,
):
  | { readonly label: string; readonly tabs: readonly QuickTab[] }
  | undefined {
  const tabs = CATALOG_LIST_OPTIONS[key]?.tabs;
  if (!tabs) return undefined;
  return {
    label: label('listToolbar.tabsLabel'),
    tabs: [
      { value: 'all', label: label('catalogList.tabs.all') },
      ...tabs.values.map((value) => {
        const condition: FilterCondition =
          typeof value === 'boolean'
            ? { field: tabs.field, op: 'eq', value }
            : { field: tabs.field, op: 'in', value: [value] };
        return {
          value: String(value),
          label: label(`catalogList.tabs.${key}.${String(value)}`),
          conditions: [condition],
        };
      }),
    ],
  };
}
