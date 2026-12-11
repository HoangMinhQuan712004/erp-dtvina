import type { ApiClient } from '@nocobase/app-client';

import { readErpSettings, type SettingGroup } from '#hooks/use-erp-settings';

/**
 * A new customer, supplier or item starts with the group, territory and unit its settings name: ERPNext puts them in the new
 * form from `sysdefaults` (`startup/boot.py:19-20`) and the Stock Settings defaults.
 */
export const SETTING_DEFAULTS: Readonly<
  Record<
    string,
    { group: SettingGroup; fields: Readonly<Record<string, string>> }
  >
> = {
  customer: {
    group: 'selling',
    fields: { customerGroup: 'customerGroup', territory: 'territory' },
  },
  supplier: { group: 'buying', fields: { supplierGroup: 'supplierGroup' } },
  item: { group: 'stock', fields: { itemGroup: 'itemGroup', uom: 'stockUom' } },
};

/** The values a new record of this catalog starts with; empty for a catalog whose settings name none. */
export async function readSettingDefaults(
  api: ApiClient,
  key: string,
): Promise<Record<string, string>> {
  const wanted = SETTING_DEFAULTS[key];
  if (!wanted) return {};
  const values = await readErpSettings(api, wanted.group);
  return Object.fromEntries(
    Object.entries(wanted.fields).flatMap(([field, setting]) => {
      const value = values[setting];
      return typeof value === 'string' && value ? [[field, value]] : [];
    }),
  );
}
