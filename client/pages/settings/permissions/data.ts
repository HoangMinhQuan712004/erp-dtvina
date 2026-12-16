import type { AuthorizationOptionsResponse } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useMemo } from 'react';

import { IDENTITY_TONES, toneOf, type IdentityTone } from '#components/tone';

import { useRolePermission, useSettingsData } from '../hooks.js';
import type { AdminItem } from './admin-item.js';
import type {
  AssignmentVia,
  Catalog,
  CatalogType,
  RecipientPage,
  RoleSummary,
  Title,
} from './model.js';

export type { AdminItem } from './admin-item.js';

export const ROLES_PATH = 'erp/permissions/roles';
export const rolePath = (key: string) =>
  `${ROLES_PATH}/${encodeURIComponent(key)}`;

export function useCatalog() {
  return useSettingsData<{ data: Catalog }>('erp/permissions/catalog');
}

/** The roles as key and title, for a field that names one: open to everyone signed in, unlike `useRoles`. */
export function useRoleNames() {
  return useSettingsData<{ data: Pick<RoleSummary, 'key' | 'title'>[] }>(
    'erp/permissions/roleNames',
    true,
  );
}

export function useRoles() {
  return useSettingsData<{ data: RoleSummary[] }>(ROLES_PATH, true);
}

/**
 * A role title: typed text, shown as it is, or a translation key with its namespace (a plugin's own role). Document
 * type, group and action titles are translation keys and go through `t` directly.
 */
export function useTitle() {
  const { t } = useTranslation();
  return useCallback(
    (title: Title, fallback: string): string =>
      title === undefined
        ? fallback
        : typeof title === 'string'
          ? title
          : t(title.key, { ns: title.ns, defaultValue: fallback }),
    [t],
  );
}

/** Query string from the defined values only. */
export function queryOf(values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** The label of an action: its own title, or the shared one of a standard action. */
export function useActionLabel() {
  const { t } = useTranslation();
  return (type: CatalogType | undefined, name: string): string => {
    const own = type?.actions.find((action) => action.name === name)?.title;
    return own
      ? t(own, { defaultValue: own })
      : t(`docs.actions.${name}`, { defaultValue: name });
  };
}

/** "Cách nhận" in words (access-redesign.md, Từ ngữ): Trực tiếp tại Phòng A, Qua đơn vị Phòng 1, Là trưởng Phòng 2… */
export function useViaLabel() {
  const { t } = useTranslation();
  return (via: AssignmentVia): string => {
    if (via.kind === 'unit')
      return t('permissionAdmin.via.unit', { unit: via.unitTitle });
    if (via.kind === 'everyone') return t('permissionAdmin.via.everyone');
    const units = (via.units ?? []).map((unit) => unit.title).join(', ');
    return units
      ? t(`permissionAdmin.via.${via.kind}At`, { units })
      : t(`permissionAdmin.via.${via.kind}`);
  };
}

/**
 * The administration items a role can hold: every resource the authorization plugin offers except document types,
 * which the matrix shows. Grants on resources not listed here (pages, other plugins' internals) stay as they are when
 * the role is saved, because the server keeps every grant the matrix does not describe.
 */
export function adminItemsOf(
  options: AuthorizationOptionsResponse,
): AdminItem[] {
  return options.sections.flatMap((section) =>
    section.subsections.flatMap((subsection) =>
      subsection.resources
        .filter(
          (resource) =>
            resource.type !== 'composite' && !resource.id.startsWith('doc.'),
        )
        .map((resource) => ({
          section: subsection.title ?? section.title,
          resource: { type: resource.type, id: resource.id },
          title: resource.title,
          description: resource.description,
          actions: resource.actions.map((action) => ({
            name: action.name,
            title: action.title,
          })),
        })),
    ),
  );
}

/**
 * The user accounts item from the catalog, labelled by the application (`userAdmin.permission.*`), since the
 * authorization plugin's options do not describe the `user` resource. Saved as an ordinary administration grant.
 */
export function userAccountsItem(
  catalog: Catalog | undefined,
): AdminItem | undefined {
  const accounts = catalog?.userAccounts;
  if (!accounts) return undefined;
  return {
    section: 'userAdmin.permission.section',
    resource: accounts.resource,
    title: 'userAdmin.permission.title',
    description: 'userAdmin.permission.description',
    actions: accounts.actions.map((action) => ({
      name: action.name,
      title: `userAdmin.permission.actions.${action.name}`,
      highRisk: action.highRisk,
    })),
  };
}

/** Every administration item a role can hold, the user accounts item first, loaded once per page. */
export function useAdminItems(): {
  readonly items: readonly AdminItem[];
  readonly loading: boolean;
  readonly error: unknown;
  readonly reload: () => void;
} {
  const catalog = useCatalog();
  const options = useSettingsData<{ data: AuthorizationOptionsResponse }>(
    'erp/permissions/adminItems',
  );
  const items = useMemo(() => {
    const accounts = userAccountsItem(catalog.data?.data);
    const rest = options.data ? adminItemsOf(options.data.data) : [];
    return accounts
      ? [
          accounts,
          ...rest.filter(
            (item) =>
              item.resource.type !== accounts.resource.type ||
              item.resource.id !== accounts.resource.id,
          ),
        ]
      : rest;
  }, [catalog.data, options.data]);
  const reloadOptions = options.reload;
  const reloadCatalog = catalog.reload;
  return {
    items,
    loading: options.loading || catalog.loading,
    error: options.error ?? catalog.error,
    reload: useCallback(() => {
      reloadOptions();
      reloadCatalog();
    }, [reloadOptions, reloadCatalog]),
  };
}

/** Titles of administration items and their actions, for the permission trail. */
export function useAdminLabel(items: readonly AdminItem[]) {
  const { t } = useTranslation();
  return useCallback(
    (resource: { type: string; id: string }, action?: string) => {
      const item = items.find(
        (entry) =>
          entry.resource.type === resource.type &&
          entry.resource.id === resource.id,
      );
      const value = action
        ? item?.actions.find((entry) => entry.name === action)?.title
        : item?.title;
      if (value === undefined) return undefined;
      return typeof value === 'string'
        ? t(value, { defaultValue: value })
        : t(value.key, {
            ns: value.ns,
            defaultValue: value.defaultValue ?? value.key,
          });
    },
    [items, t],
  );
}

/**
 * A role's identity tone (visual-language.md step 5): the tone an administrator picked, else the one hashed from the
 * key, which is what every role shows until someone picks one.
 */
export function roleTone(role: {
  readonly key: string;
  readonly tone?: string | null;
}): IdentityTone {
  return IDENTITY_TONES.includes(role.tone as IdentityTone)
    ? (role.tone as IdentityTone)
    : toneOf(role.key);
}

/**
 * The tone of a role by its key, for chips that know only keys (the Users list, a profile). The role list is read once
 * when the viewer may read roles; otherwise every key is hashed, as before tones could be picked.
 */
export function useRoleTone(): (key: string) => IdentityTone {
  const canRead = useRolePermission('read');
  const roles = useSettingsData<{ data: RoleSummary[] }>(ROLES_PATH, {
    active: canRead,
  });
  const picked = useMemo(
    () =>
      new Map(
        (canRead ? (roles.data?.data ?? []) : []).map((role) => [
          role.key,
          role.tone,
        ]),
      ),
    [canRead, roles.data],
  );
  return useCallback(
    (key: string) => roleTone({ key, tone: picked.get(key) }),
    [picked],
  );
}

/** How a person receives a role, as the Recipients tab filters it (roles-page-ui.md, mục 5); `position` is head or deputy. */
export type RecipientVia = 'direct' | 'unit' | 'position' | 'everyone';
export const RECIPIENT_VIAS: readonly RecipientVia[] = [
  'direct',
  'unit',
  'position',
  'everyone',
];

/** `GET …/recipients` with the counts of its filter buttons (after the search, before `via`). */
export interface RecipientPageWithCounts extends RecipientPage {
  readonly counts?: Readonly<Record<'all' | RecipientVia, number>>;
}

/** The fixed identity tone of each way a role is received (mục 5, "Mỗi loại một màu nhận diện cố định"). */
export const VIA_TONES: Readonly<Record<AssignmentVia['kind'], IdentityTone>> =
  {
    direct: 'green',
    unit: 'blue',
    head: 'violet',
    deputy: 'violet',
    everyone: 'amber',
  };

/** "Loại" of the permission history (mục 5), with its fixed tone. */
export type HistoryKind = 'recipients' | 'roleUpdate' | 'roleLifecycle';
export const HISTORY_KINDS: readonly HistoryKind[] = [
  'recipients',
  'roleUpdate',
  'roleLifecycle',
];
const KIND_OF_ACTION: Readonly<Record<string, HistoryKind>> = {
  'permission.assign': 'recipients',
  'permission.unassign': 'recipients',
  'permission.userRoles': 'recipients',
  'permission.roleUpdate': 'roleUpdate',
  'permission.roleCreate': 'roleLifecycle',
  'permission.roleDelete': 'roleLifecycle',
};
/** The kind of a trail row; an organisation change has none. */
export const historyKindOf = (action: string): HistoryKind | undefined =>
  KIND_OF_ACTION[action];
export const HISTORY_TONES: Readonly<Record<HistoryKind, IdentityTone>> = {
  recipients: 'blue',
  roleUpdate: 'violet',
  roleLifecycle: 'orange',
};

/**
 * The short label of how a person receives a role (mục 5): only what means something. "Trực tiếp", "Trực tiếp, tại
 * Phòng Kế toán", "Qua Ban giám đốc", "Trưởng Phòng Kinh doanh", "Phó Kho Hà Nội", "Mọi người"; never "Mọi đơn vị".
 */
export function useViaChipLabel() {
  const { t } = useTranslation();
  return useCallback(
    (via: AssignmentVia): string => {
      if (via.kind === 'unit')
        return t('permissionAdmin.recipients.via.unit', {
          unit: via.unitTitle,
        });
      if (via.kind === 'everyone')
        return t('permissionAdmin.recipients.via.everyone');
      const units = (via.units ?? []).map((unit) => unit.title).join(', ');
      return units
        ? t(`permissionAdmin.recipients.via.${via.kind}At`, { units })
        : t(`permissionAdmin.recipients.via.${via.kind}`);
    },
    [t],
  );
}

/** The address keys of the log filters, shared by a role's Nhật ký and Nhật ký chung. */
export const HISTORY_PARAMS = [
  'from',
  'to',
  'logKind',
  'logActor',
  'logActorName',
  'logRole',
] as const;

/** A role's tabs; its change log is "Nhật ký" (`log`), components.md "A record's change log is its own tab". */
export const ROLE_SUBS = ['permissions', 'assignees', 'log'] as const;
export type RoleSub = (typeof ROLE_SUBS)[number];

/**
 * The address keys that belong to one tab of one role (the matrix's `m`, `q`, `granted`, `risk`; the recipients'
 * `rq`, `via`; the history filters): dropped when the role or the tab changes.
 */
export const SUB_PARAMS = [
  'm',
  'q',
  'granted',
  'risk',
  'rq',
  'via',
  'from',
  'to',
  'logKind',
  'logActor',
  'logActorName',
  'logRole',
] as const;

/** The tabs a role has: a role that skips every check has no Quyền (mục 5, "Vai trò toàn quyền"). */
export function subsOf(role: Pick<RoleSummary, 'unrestricted'>): RoleSub[] {
  return role.unrestricted ? ['assignees', 'log'] : [...ROLE_SUBS];
}

/** The address of a role's Nhật ký before it was renamed; the page rewrites it to `log`. */
export const LEGACY_LOG_SUB = 'history';

/** The tab shown for the address: the one asked for when the role has it, else its first. */
export function subOf(
  role: Pick<RoleSummary, 'unrestricted'>,
  requested: string | null,
): RoleSub {
  const subs = subsOf(role);
  // The tab was `history` until 2026-11-24; links saved before still open it.
  const wanted = requested === LEGACY_LOG_SUB ? 'log' : requested;
  return subs.find((item) => item === wanted) ?? subs[0];
}

export const clearSubParams = (): Record<string, undefined> =>
  Object.fromEntries(SUB_PARAMS.map((key) => [key, undefined]));
