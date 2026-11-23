import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { PendingButton } from '#components/pending-button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';

import { SettingsError, SettingsLoading } from '../shared.js';
import {
  queryOf,
  useAdminItems,
  useAdminLabel,
  useCatalog,
  useRoles,
  useTitle,
} from './data.js';
import type { TrailRow } from './model.js';

export interface TrailQuery {
  readonly role?: string;
  readonly userId?: string;
  readonly actorId?: string;
  readonly from?: string;
  readonly to?: string;
}

const STALE = {
  key: '',
  rows: [] as TrailRow[],
  next: null,
  loading: true,
  error: undefined,
};

interface LogPage {
  readonly data: TrailRow[];
  readonly meta: { nextCursor: string | null };
}

interface TypeChange {
  readonly type: string;
  readonly before: { actions: string[] };
  readonly after: { actions: string[] };
}

/**
 * Lịch sử quyền (access-redesign.md): the one permission history table, by the same name everywhere: the Vai trò page's
 * own tab, a role's tab (`role`) and the person's history in their profile (`userId`). It names document types and
 * administration items itself, so every place reads the same.
 */
export function PermissionHistory({
  query,
  emptyMessage,
}: {
  readonly query: TrailQuery;
  readonly emptyMessage?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const catalog = useCatalog();
  const adminLabel = useAdminLabel(useAdminItems().items);
  const typeTitle = useMemo(() => {
    const types = new Map(
      (catalog.data?.data.types ?? []).map((type) => [type.key, type.title]),
    );
    return (key: string) => {
      const value = types.get(key);
      return value ? t(value, { defaultValue: value }) : key;
    };
  }, [catalog.data, t]);
  return (
    <TrailList
      query={query}
      typeTitle={typeTitle}
      adminLabel={adminLabel}
      emptyMessage={emptyMessage}
    />
  );
}

/**
 * The permission trail, newest first, 30 rows per page with "Tải thêm" (permissions.md, mục 7). Used for one role
 * (Lịch sử), one person (Lịch sử quyền) and the whole log.
 */
export function TrailList({
  query,
  typeTitle,
  adminLabel,
  emptyMessage,
}: {
  readonly query: TrailQuery;
  readonly typeTitle?: (type: string) => string;
  /** The title of an administration item, or of one of its actions when `action` is given. */
  readonly adminLabel?: AdminLabel;
  readonly emptyMessage?: ReactNode;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const queryKey = queryOf({ ...query, pageSize: 30 });
  const [raw, setRaw] = useState<{
    key: string;
    rows: TrailRow[];
    next: string | null;
    error?: unknown;
    loading: boolean;
  }>({ key: '', rows: [], next: null, loading: true });
  const [revision, setRevision] = useState(0);
  const requestKey = `${queryKey}#${revision}`;

  useEffect(() => {
    const controller = new AbortController();
    api
      .request<LogPage>({
        path: `erp/permissions/log${queryKey}`,
        signal: controller.signal,
      })
      .then(
        (page) =>
          setRaw({
            key: requestKey,
            rows: page.data,
            next: page.meta.nextCursor,
            loading: false,
          }),
        (error: unknown) => {
          if (!controller.signal.aborted)
            setRaw({
              key: requestKey,
              rows: [],
              next: null,
              error,
              loading: false,
            });
        },
      );
    return () => controller.abort();
  }, [api, queryKey, requestKey]);
  // A result of another query or refresh is never shown.
  const state = raw.key === requestKey ? raw : STALE;

  const more = async () => {
    if (!state.next) return;
    setRaw((old) => ({ ...old, loading: true }));
    try {
      const page = await api.request<LogPage>({
        path: `erp/permissions/log${queryOf({ ...query, pageSize: 30, cursor: state.next })}`,
      });
      setRaw((old) => ({
        ...old,
        rows: [...old.rows, ...page.data],
        next: page.meta.nextCursor,
        loading: false,
      }));
    } catch (error) {
      setRaw((old) => ({ ...old, error, loading: false }));
    }
  };

  const format = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const describe = useDescribe(typeTitle, adminLabel);

  if (state.error && !state.rows.length)
    return (
      <SettingsError
        error={state.error}
        retry={() => setRevision((v) => v + 1)}
      />
    );
  if (state.loading && !state.rows.length) return <SettingsLoading />;
  if (!state.rows.length)
    return (
      <p className='text-sm text-muted-foreground'>
        {emptyMessage ?? t('permissionAdmin.trail.empty')}
      </p>
    );
  return (
    <div className='flex flex-col gap-3'>
      <ul className='flex flex-col divide-y rounded-lg border md:hidden'>
        {state.rows.map((row) => (
          <li key={row.id} className='flex flex-col gap-1 p-3 text-sm'>
            <span className='font-medium'>{actionLabel(t, row.action)}</span>
            <span>{describe(row)}</span>
            <span className='text-xs text-muted-foreground'>
              {format.format(new Date(row.occurredAt))}{' '}
              {row.actorName ??
                row.actorId ??
                t('permissionAdmin.trail.system')}
            </span>
          </li>
        ))}
      </ul>
      <div className='hidden md:block'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('permissionAdmin.trail.time')}</TableHead>
              <TableHead>{t('permissionAdmin.trail.actor')}</TableHead>
              <TableHead>{t('permissionAdmin.trail.action')}</TableHead>
              <TableHead>{t('permissionAdmin.trail.change')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {state.rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className='whitespace-nowrap tabular-nums'>
                  {format.format(new Date(row.occurredAt))}
                </TableCell>
                <TableCell>
                  {row.actorName ??
                    row.actorId ??
                    t('permissionAdmin.trail.system')}
                </TableCell>
                <TableCell className='whitespace-nowrap'>
                  {actionLabel(t, row.action)}
                </TableCell>
                <TableCell className='whitespace-normal'>
                  {describe(row)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {state.error ? <SettingsError error={state.error} /> : null}
      {state.next ? (
        <PendingButton
          variant='outline'
          className='self-start'
          busy={state.loading}
          onClick={() => void more()}
        >
          {t('permissionAdmin.trail.loadMore')}
        </PendingButton>
      ) : null}
    </div>
  );
}

type T = ReturnType<typeof useTranslation>['t'];

/** A detail value as text; anything but a string or a number reads as empty. */
const str = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

function actionLabel(t: T, action: string): string {
  const name = action.replace(/^permission\./u, '');
  return t(`permissionAdmin.trail.actions.${name}`, { defaultValue: name });
}

/** One line per row: what changed, in words (role names, action names, units), never field values. */
export type AdminLabel = (
  resource: { type: string; id: string },
  action?: string,
) => string | undefined;

function useDescribe(
  typeTitle?: (type: string) => string,
  adminLabel?: AdminLabel,
) {
  const { t } = useTranslation();
  // Role keys in a person's role change read as role names (UX review F20); a role deleted since keeps its key.
  const roles = useRoles();
  const titleOf = useTitle();
  const roleName = (key: string) => {
    const found = roles.data?.data.find((item) => item.key === key);
    return found ? titleOf(found.title, found.key) : key;
  };
  const actionName = (name: string) =>
    t(`docs.actions.${name}`, { defaultValue: name });
  const list = (names: readonly string[]) =>
    names.length
      ? names.map(actionName).join(', ')
      : t('permissionAdmin.trail.none');
  const adminList = (
    resource: { type: string; id: string },
    names: readonly string[],
  ) =>
    names.length
      ? names.map((name) => adminLabel?.(resource, name) ?? name).join(', ')
      : t('permissionAdmin.trail.none');
  return (row: TrailRow): ReactNode => {
    const details = row.changes?.details ?? {};
    // A role named by its key only (older rows) reads as the role's title while the role exists (UX review F17).
    const role = details.roleTitle
      ? str(details.roleTitle)
      : details.role
        ? roleName(str(details.role))
        : str(row.objectLabel ?? row.objectId ?? '');
    switch (row.action) {
      case 'permission.roleCreate':
        return details.copyFrom
          ? `${t('permissionAdmin.trail.role', { role: row.objectLabel ?? row.objectId })}. ${t('permissionAdmin.trail.copyFrom', { role: str(details.copyFrom) })}`
          : t('permissionAdmin.trail.role', {
              role: row.objectLabel ?? row.objectId,
            });
      case 'permission.roleUpdate':
      case 'permission.roleDelete': {
        const parts: string[] = [];
        const title = details.title as
          { from?: string; to?: string } | undefined;
        if (title)
          parts.push(
            t('permissionAdmin.trail.title', {
              from: title.from,
              to: title.to,
            }),
          );
        if (details.description)
          parts.push(t('permissionAdmin.trail.description'));
        for (const change of (details.documents as TypeChange[] | undefined) ??
          [])
          parts.push(
            t('permissionAdmin.trail.admin', {
              item: typeTitle?.(change.type) ?? change.type,
              from: list(change.before.actions),
              to: list(change.after.actions),
            }),
          );
        for (const change of (details.admin as
          | {
              resource: { type: string; id: string };
              before: string[];
              after: string[];
            }[]
          | undefined) ?? [])
          parts.push(
            t('permissionAdmin.trail.admin', {
              item: adminLabel?.(change.resource) ?? change.resource.id,
              from: adminList(change.resource, change.before),
              to: adminList(change.resource, change.after),
            }),
          );
        return (
          <span className='flex flex-col gap-0.5'>
            <span className='font-medium'>
              {t('permissionAdmin.trail.role', {
                role: row.objectLabel ?? row.objectId,
              })}
            </span>
            {parts.map((part) => (
              <span key={part}>{part}</span>
            ))}
          </span>
        );
      }
      case 'permission.assign':
      case 'permission.unassign': {
        const subject = details.subject as
          { type?: string; id?: string } | undefined;
        const who =
          subject?.type === 'user'
            ? (row.objectLabel ?? t('permissionAdmin.trail.subject.user'))
            : subject?.type === 'org.unit'
              ? t('permissionAdmin.trail.subject.unit', {
                  unit: str(details.unitTitle ?? subject.id ?? ''),
                })
              : subject?.type === 'org.head'
                ? t('permissionAdmin.trail.subject.head')
                : subject?.type === 'org.deputy'
                  ? t('permissionAdmin.trail.subject.deputy')
                  : (subject?.id ?? '');
        return t('permissionAdmin.trail.assignTo', { role, subject: who });
      }
      case 'permission.userRoles': {
        const keys = (value: unknown): string[] =>
          (Array.isArray(value) ? value : [value]).map(str).filter(Boolean);
        const added = keys(details.added);
        const removed = keys(details.removed);
        if (added.length || removed.length)
          return (
            <span className='flex flex-col gap-0.5'>
              {row.objectLabel ? (
                <span className='font-medium'>{row.objectLabel}</span>
              ) : null}
              {added.length ? (
                <span>
                  {t('permissionAdmin.trail.rolesAdded', {
                    roles: added.map(roleName).join(', '),
                  })}
                </span>
              ) : null}
              {removed.length ? (
                <span>
                  {t('permissionAdmin.trail.rolesRemoved', {
                    roles: removed.map(roleName).join(', '),
                  })}
                </span>
              ) : null}
            </span>
          );
        const scopes = (details.roleScopes ?? {}) as Record<string, unknown>;
        return Object.values(scopes).flatMap(keys).map(roleName).join(', ');
      }
      case 'permission.orgChange': {
        const change = str(details.change) || 'other';
        return t(`permissionAdmin.trail.org.${change}`, {
          unit: str(details.unitTitle ?? ''),
          defaultValue: t('permissionAdmin.trail.org.other', {
            unit: str(details.unitTitle ?? ''),
          }),
        });
      }
      default:
        return row.objectLabel ?? row.objectId ?? '';
    }
  };
}
