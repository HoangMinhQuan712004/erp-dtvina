import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

/**
 * System, Selling, Buying and Stock Settings (`GET /api/settings/:group`, server/settings/erp-settings.ts), read once and kept for
 * half a minute. A form reads them for what ERPNext reads them for: the group a new customer starts in, whether a customer's code is
 * its name, the digits of an amount.
 */
export type SettingGroup =
  'system' | 'selling' | 'buying' | 'stock' | 'manufacturing';
export type SettingsValues = Readonly<
  Record<string, string | number | boolean | null>
>;

const TTL = 30_000;
const cache = new Map<
  SettingGroup,
  { at: number; promise: Promise<SettingsValues>; value?: SettingsValues }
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
  const entry: NonNullable<ReturnType<typeof cache.get>> = {
    at: Date.now(),
    value: held?.value,
    promise: api
      .request<{ data: SettingsValues }>({ path: `settings/${group}` })
      .then(({ data }) => {
        // An answer equal to the one already read keeps its identity, so nothing is drawn again for it.
        if (JSON.stringify(entry.value) !== JSON.stringify(data))
          entry.value = data;
        return entry.value as SettingsValues;
      })
      .catch(() => {
        cache.delete(group);
        return {};
      }),
  };
  cache.set(group, entry);
  return entry.promise;
}

/** The values of one group, `undefined` until they are read. */
export function useErpSettings(
  group: SettingGroup,
): SettingsValues | undefined {
  const api = useApiClient();
  // What was read before is there at the first pass.
  const [value, setValue] = useState(() => cache.get(group)?.value);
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
 * of the config says so for the catalogs ERPNext names by a field; a customer, a supplier and an item take their code from the
 * numbering page (owner, 2026-12-18) and show it.
 */
export function hidesCode(config: {
  readonly key: string;
  readonly hideCode?: boolean;
}): boolean {
  return Boolean(config.hideCode);
}

const MANUAL_TTL = 30_000;
const manualCache = new Map<
  string,
  { at: number; promise: Promise<boolean> }
>();

/** Forget what was read of "Cho nhập tay" (the numbering page changed it). */
export function forgetManualNumber(): void {
  manualCache.clear();
}

/**
 * Whether a new record of the type may take a code typed by hand: the "Cho nhập tay" switch of the numbering page
 * (`GET /api/documents/:type/numbering`), `undefined` until it is read or while `active` is false.
 */
export function useManualNumber(
  typeKey: string,
  active: boolean,
): boolean | undefined {
  const api = useApiClient();
  const [value, setValue] = useState<{ key: string; manual: boolean }>();
  useEffect(() => {
    if (!active) return;
    let live = true;
    let held = manualCache.get(typeKey);
    if (!held || Date.now() - held.at >= MANUAL_TTL) {
      const promise = api
        .request<{ data: { manualNumber: boolean } }>({
          path: `documents/${encodeURIComponent(typeKey)}/numbering`,
        })
        .then(({ data }) => data.manualNumber)
        .catch(() => {
          manualCache.delete(typeKey);
          return false;
        });
      held = { at: Date.now(), promise };
      manualCache.set(typeKey, held);
    }
    void held.promise.then((manual) => {
      if (live) setValue({ key: typeKey, manual });
    });
    return () => {
      live = false;
    };
  }, [api, typeKey, active]);
  return active && value?.key === typeKey ? value.manual : undefined;
}
