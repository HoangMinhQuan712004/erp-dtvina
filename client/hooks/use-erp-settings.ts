import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

/**
 * System, Selling, Buying and Stock Settings (`GET /api/settings/:group`, server/settings/erp-settings.ts), read once and kept for
 * half a minute. A form reads them for what ERPNext reads them for: the group a new customer starts in, whether a customer's code is
 * its name, the digits of an amount.
 */
export type SettingGroup = 'system' | 'selling' | 'buying' | 'stock';
export type SettingsValues = Readonly<
  Record<string, string | number | boolean | null>
>;

const TTL = 30_000;
const cache = new Map<
  SettingGroup,
  { at: number; promise: Promise<SettingsValues> }
>();

/** Forget what was read (a settings page saved). */
export function forgetErpSettings(group?: SettingGroup): void {
  if (group) cache.delete(group);
  else cache.clear();
}

export function readErpSettings(
  api: ReturnType<typeof useApiClient>,
  group: SettingGroup,
): Promise<SettingsValues> {
  const held = cache.get(group);
  if (held && Date.now() - held.at < TTL) return held.promise;
  const promise = api
    .request<{ data: SettingsValues }>({ path: `settings/${group}` })
    .then(({ data }) => data)
    .catch(() => {
      cache.delete(group);
      return {};
    });
  cache.set(group, { at: Date.now(), promise });
  return promise;
}

/** The values of one group, `undefined` until they are read. */
export function useErpSettings(group: SettingGroup): SettingsValues | undefined {
  const api = useApiClient();
  const [value, setValue] = useState<SettingsValues>();
  useEffect(() => {
    let live = true;
    void readErpSettings(api, group).then((found) => {
      if (live) setValue(found);
    });
    return () => {
      live = false;
    };
  }, [api, group]);
  return value;
}

/**
 * Whether a catalog shows no code: it is named by its name, so the code is that name (docs/design/catalogs.md, "Đặt tên"). `hideCode`
 * of the config says so for the catalogs ERPNext names by a field; a customer or a supplier is named by its name while Selling or
 * Buying Settings says so. An item shows its code (typed, or numbered).
 */
export function useHideCode(config: {
  readonly key: string;
  readonly hideCode?: boolean;
}): boolean {
  const selling = useErpSettings(config.key === 'customer' ? 'selling' : 'system');
  const buying = useErpSettings(config.key === 'supplier' ? 'buying' : 'system');
  if (config.hideCode) return true;
  if (config.key === 'customer') return selling?.custMasterName !== 'series';
  if (config.key === 'supplier') return buying?.suppMasterName !== 'series';
  return false;
}
