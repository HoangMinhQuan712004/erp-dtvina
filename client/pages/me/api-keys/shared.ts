import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';
import type { KeyPermissionEditorProps } from '@nocobase/app-plugin-authorization/client/settings';
import { useMemo } from 'react';

import { agoText, daysUntil } from '../../settings/technical/format.js';

/**
 * Personal API keys (docs/design/vong-2-ca-nhan.md): the requests and small parts the three pages share. They call the
 * same `/api/apiKeys` routes as the plugin's own pages, which answer only the caller's own keys, so no authorization
 * is added here.
 */

export type PermissionGrant = KeyPermissionEditorProps['value'][number];
export interface KeyPermissions {
  readonly grants: readonly PermissionGrant[];
  readonly objects?: Readonly<Record<string, readonly string[]>>;
}
export interface PersonalKey {
  readonly id: string;
  readonly name: string | null;
  readonly description?: string | null;
  readonly start: string | null;
  readonly createdAt: string;
  readonly expiresAt: string | null;
  readonly lastUsedAt: string | null;
  readonly enabled: boolean;
  /** `null` is "Giống tôi": the key does whatever its owner can. */
  readonly permissions: KeyPermissions | null;
  readonly lapsed?: readonly PermissionGrant[];
}
export interface CreatedKey {
  readonly key: PersonalKey;
  readonly secret: string;
}

/** Days a key may sit unused before the list calls it out; the plugin's own limit. */
export const IDLE_DAYS = 90;
/** Days left under which an expiry is called out. */
export const EXPIRES_SOON_DAYS = 7;

export type KeyState = 'expired' | 'expiresSoon' | 'idle' | 'ok';

/** What a key needs from its owner, if anything. */
export function keyState(key: PersonalKey, now = Date.now()): KeyState {
  const left = daysUntil(key.expiresAt, now);
  if (left !== undefined && left <= 0) return 'expired';
  if (left !== undefined && left <= EXPIRES_SOON_DAYS) return 'expiresSoon';
  const since = new Date(key.lastUsedAt ?? key.createdAt).getTime();
  if (Math.floor((now - since) / 86_400_000) >= IDLE_DAYS) return 'idle';
  return 'ok';
}

export function useKeysApi() {
  const api = useApiClient();
  return useMemo(
    () => ({
      list: () =>
        api.request<{
          data: PersonalKey[];
          meta: { total: number; mayCreate: boolean };
        }>({ path: 'apiKeys' }),
      get: async (id: string) =>
        (
          await api.request<{ data: PersonalKey }>({
            path: `apiKeys/${encodeURIComponent(id)}`,
          })
        ).data,
      rotate: async (id: string) =>
        (
          await api.request<{ data: CreatedKey }>({
            path: `apiKeys/${encodeURIComponent(id)}/rotate`,
            method: 'POST',
          })
        ).data,
      revoke: async (id: string) => {
        await api.request({
          path: `apiKeys/${encodeURIComponent(id)}`,
          method: 'DELETE',
        });
      },
    }),
    [api],
  );
}

/** How many permissions a key holds, on how many objects. */
export function countPermissions(permissions: KeyPermissions): {
  readonly actions: number;
  readonly objects: number;
} {
  return {
    actions: permissions.grants.reduce(
      (total, grant) => total + grant.actions.length,
      0,
    ),
    objects: permissions.grants.length,
  };
}

/** The line under a key's name: the first characters it starts with and when it was made. */
export function lastUsedText(
  key: PersonalKey,
  language: string,
  never: string,
): string {
  return key.lastUsedAt ? agoText(key.lastUsedAt, language) : never;
}

/** Calls a key made in the last 7 days: `days` is today first, `total` their sum (`GET me/apiKeyUsage`). */
export interface KeyUsage {
  readonly days: readonly number[];
  readonly total: number;
}

/**
 * The 7-day calls of these keys from the daily counter. Undefined while it loads or when it cannot be read: a screen
 * then leaves the number out and never shows a false zero.
 */
export function useKeyUsage(
  ids: readonly string[],
  revision = 0,
): Readonly<Record<string, KeyUsage>> | undefined {
  const api = useApiClient();
  const [usage, setUsage] = useState<Record<string, KeyUsage>>();
  const joined = ids.slice(0, 50).join(',');
  useEffect(() => {
    if (!joined) return undefined;
    let active = true;
    api
      .request<{ data: Record<string, KeyUsage> }>({
        path: `me/apiKeyUsage?ids=${encodeURIComponent(joined)}`,
      })
      .then(
        (result) => {
          if (active) setUsage(result.data);
        },
        () => undefined,
      );
    return () => {
      active = false;
    };
  }, [api, joined, revision]);
  return usage;
}

/** The status chip's tone of each state a key can be in (`StatusBadge`). */
export const STATUS_TONE = {
  ok: 'success',
  expiresSoon: 'warning',
  idle: 'warning',
  expired: 'danger',
} as const;
