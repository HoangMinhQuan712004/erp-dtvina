import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import type {
  UsersOptions,
  UserRoleScopeOption,
} from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useMemo } from 'react';

import type { IdentityTone } from '#components/tone';
import { unitToneOf } from '#components/unit-tone';

import { useSettingsData } from '../hooks.js';
import {
  chunk,
  errorDetails,
  type BulkOutcome,
  type DeletionRow,
} from './model.js';

/** Hooks and requests the Users pages share. Components live in their own modules, so fast refresh keeps working. */

export interface BulkPerson {
  readonly id: string;
  readonly name: string;
  readonly disabledAt?: string | null;
}

export interface ResultRow {
  readonly id: string;
  readonly name: string;
  readonly ok: boolean;
  readonly reason?: string;
}

export interface PasswordPolicy {
  readonly minLength: number;
  readonly maxLength: number;
}

/** The Authentication plugin's rule (`GET /erp/users/passwordPolicy`), 8 to 128 until it answers. */
export function usePasswordPolicy(): PasswordPolicy {
  const request = useSettingsData<{ data: PasswordPolicy }>(
    'erp/users/passwordPolicy',
  );
  return request.data?.data ?? { minLength: 8, maxLength: 128 };
}

/** The roles of the application scope with their names, for chips and pickers. */
export function useRoleCatalog() {
  const { t } = useTranslation();
  const options = useSettingsData<{ data: UsersOptions }>('users/options');
  const scope: UserRoleScopeOption | undefined =
    options.data?.data.roleScopes?.find((item) => item.key === 'app') ??
    options.data?.data.roleScopes?.[0];
  const title = useCallback(
    (key: string): string => {
      const option = scope?.options.find((item) => item.value === key);
      if (!option) return key;
      return option.labelI18nKey
        ? t(option.labelI18nKey, {
            ns: option.labelI18nNs,
            defaultValue: option.label,
          })
        : option.label;
    },
    [scope, t],
  );
  return {
    scope,
    options: scope?.options ?? [],
    title,
    loading: options.loading,
    error: options.error,
    reload: options.reload,
  };
}

/**
 * The tone of a unit, from the top-level unit above it (visual-language.md): the tree is read once when the viewer may
 * read the organisation, otherwise the unit's own id is hashed.
 */
export function useUnitTone(): (unitId: string) => IdentityTone {
  const canRead = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'read',
  }).can;
  const units = useSettingsData<{
    data: readonly { id: string; parentId: string | null }[];
  }>('org/units', { active: canRead });
  const parents = useMemo(
    () =>
      new Map(
        (
          (canRead && Array.isArray(units.data?.data)
            ? units.data.data
            : []) as readonly { id: string; parentId: string | null }[]
        ).map((unit) => [unit.id, unit.parentId] as const),
      ),
    [canRead, units.data],
  );
  return useCallback(
    (unitId: string) => unitToneOf(unitId, (id) => parents.get(id)),
    [parents],
  );
}

type Field = 'name' | 'username' | 'email';

/** Field-level messages from the 409 or 400 body of the account routes; a duplicate names who holds the value. */
export function useFieldMessages(
  error: unknown,
): Partial<Record<Field, string>> {
  const { t } = useTranslation();
  const { violations, metadata } = errorDetails(error);
  const holders = (metadata.holders ?? {}) as Partial<
    Record<Field, { name?: string } | null>
  >;
  const messages: Partial<Record<Field, string>> = {};
  for (const violation of violations) {
    const field = violation.field as Field;
    if (field !== 'email' && field !== 'username' && field !== 'name') continue;
    const holder = holders[field];
    messages[field] =
      holder?.name && field !== 'name'
        ? t(
            field === 'email'
              ? 'userAdmin.errors.USER_EMAIL_CONFLICT'
              : 'userAdmin.errors.USER_USERNAME_CONFLICT',
            { name: holder.name },
          )
        : violation.reason === 'USERNAME_INVALID'
          ? t('userAdmin.usernameRule')
          : field !== 'name' && violation.reason.includes('CONFLICT')
            ? t('userAdmin.errors.identityReserved')
            : (violation.description ?? t('userAdmin.errors.OTHER'));
  }
  return messages;
}

/** Runs one of the bulk account routes in batches of 100 and joins the answers, one row per person. */
export async function runBulk(
  request: <T>(path: string, json: unknown) => Promise<T>,
  action: 'disable' | 'enable' | 'revokeSessions' | 'delete',
  people: readonly BulkPerson[],
): Promise<ResultRow[]> {
  const names = new Map(people.map((person) => [person.id, person.name]));
  const rows: ResultRow[] = [];
  for (const part of chunk(people.map((person) => person.id))) {
    const answer = await request<{ data: (BulkOutcome | DeletionRow)[] }>(
      `erp/users/${action}`,
      { userIds: part },
    );
    for (const item of answer.data) {
      const ok = 'ok' in item ? item.ok : Boolean(item.deleted);
      const reason = 'ok' in item ? item.reason : item.reasons[0];
      rows.push({
        id: item.id,
        name: names.get(item.id) ?? item.id,
        ok,
        reason,
      });
    }
  }
  return rows;
}

/**
 * The signed-in user's id, for "(you)" and the self guards. The application always mounts the authentication
 * provider; a page rendered without it (a component test) simply has no "you".
 */
export function useSelfId(): string | undefined {
  try {
    return useAuthentication().session?.user.id;
  } catch {
    return undefined;
  }
}
