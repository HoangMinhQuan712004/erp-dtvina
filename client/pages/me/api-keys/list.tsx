import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { KeyRound, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from 'react';
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useOutlet,
} from 'react-router';

import {
  CellStack,
  DataTable,
  DataTableColumnHeader,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { ConfirmDialog, TileLead } from '#components/overlay';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { RowActions } from '#components/row-actions';
import type { Tone } from '#components/tone';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';

import { agoText, daysUntil } from '../../settings/technical/format.js';
import { ScopeChip, Suggestion, TitleWithScope } from '../parts.js';
import { useFigure } from '../use-figure.js';
import { useTitle } from '../../settings/permissions/data.js';
import type { AccessModule } from './create-model.js';
import { ceilingParts } from './create-model.js';
import { RotatedDialog } from './rotated-dialog.js';
import {
  countPermissions,
  keyState,
  useKeysApi,
  useKeyUsage,
  type CreatedKey,
  type KeyState,
  type PersonalKey,
} from './shared.js';

/**
 * Personal settings › API key (storage/ui-workflow/vong-3/ca-nhan-v4/ghi-chu.md). It replaces the API keys plugin's
 * personal list at the same route (`API_KEY_ROUTES.personal`, `client/route-overrides.ts`) and reads the same
 * `/api/apiKeys` routes. The question is "do my keys still work, is there one to tidy". A Sức khoẻ column follows the
 * name and the keys are ordered by it: Thiếu quyền (refused in the last 7 days), Sắp hết hạn or Hết hạn, Lâu chưa dùng,
 * then Khoẻ. A row with something to do has exactly one button; a healthy row only opens the key. The refused requests
 * are the page's one suggestion (`GET me/apiKeyDenials`, M5): one tap adds exactly the missing permission, which the
 * server offers only when the person holds it. The 7-day chart column is gone, a healthy key keeps the call count in its
 * health cell. The create and detail pages are the list's child routes and take its place while open.
 */

interface Denial {
  readonly keyId: string;
  readonly keyName: string | null;
  readonly route: string;
  readonly count: number;
  readonly lastAt: string;
  readonly suggestion: {
    readonly resource: { readonly type: string; readonly id: string };
    readonly action: string;
  } | null;
}

type Health = 'denied' | KeyState;
const ORDER: Record<Health, number> = {
  denied: 0,
  expired: 1,
  expiresSoon: 2,
  idle: 3,
  ok: 4,
};
const HEALTH_TONE: Record<Health, Tone> = {
  denied: 'amber',
  expired: 'rose',
  expiresSoon: 'amber',
  idle: 'amber',
  ok: 'green',
};

export default function PersonalKeysPage(): ReactElement {
  const outlet = useOutlet();
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  if (outlet) return <Outlet context={{ reload }} />;
  return <KeyList revision={revision} />;
}

function KeyList({ revision }: { readonly revision: number }): ReactElement {
  const { t, i18n } = useTranslation();
  const keysApi = useKeysApi();
  const api = useApiClient();
  const toaster = useToaster();
  const location = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState<{
    readonly keys: PersonalKey[];
    readonly mayCreate: boolean;
  }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [local, setLocal] = useState(0);
  const [revoking, setRevoking] = useState<PersonalKey | undefined>();
  const [rotating, setRotating] = useState<PersonalKey | undefined>();
  const [rotated, setRotated] = useState<CreatedKey | undefined>();
  const [busy, setBusy] = useState(false);
  const [now] = useState(Date.now);
  const denials = useFigure<Denial[]>('me/apiKeyDenials', {
    query: { v: String(local + revision) },
  });
  const usage = useKeyUsage(
    state?.keys.map((key) => key.id) ?? [],
    local + revision,
  );

  useEffect(() => {
    let active = true;
    keysApi.list().then(
      (result) => {
        if (active) {
          setFailed(false);
          setState({ keys: result.data, mayCreate: result.meta.mayCreate });
        }
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [keysApi, revision, attempt, local, location.key]);

  const deniedBy = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of denials.data ?? [])
      map.set(row.keyId, (map.get(row.keyId) ?? 0) + row.count);
    return map;
  }, [denials.data]);
  const healthOf = useCallback(
    (key: PersonalKey): Health =>
      deniedBy.has(key.id) && keyState(key, now) === 'ok'
        ? 'denied'
        : keyState(key, now),
    [deniedBy, now],
  );
  const suggestions = useMemo(
    () =>
      (denials.data ?? [])
        .filter(
          (row) =>
            row.suggestion !== null &&
            state?.keys.some(
              (key) => key.id === row.keyId && key.permissions !== null,
            ),
        )
        .sort((a, b) => b.count - a.count),
    [denials.data, state],
  );
  const suggestion = suggestions[0];

  const addPermission = async (row: Denial): Promise<void> => {
    if (!row.suggestion) return;
    setBusy(true);
    try {
      await api.request({
        path: `me/apiKeys/${encodeURIComponent(row.keyId)}/addPermission`,
        method: 'POST',
        json: row.suggestion,
      });
      toaster.show({
        type: 'success',
        title: t('personal.me.apiKeys.added'),
      });
      setLocal((value) => value + 1);
    } catch {
      toaster.show({ type: 'error', title: t('personal.apiKeys.failed') });
    } finally {
      setBusy(false);
    }
  };
  const confirmRevoke = async (): Promise<void> => {
    if (!revoking) return;
    setBusy(true);
    try {
      await keysApi.revoke(revoking.id);
      toaster.show({ type: 'success', title: t('personal.apiKeys.revoked') });
      setRevoking(undefined);
      setLocal((value) => value + 1);
    } catch {
      toaster.show({ type: 'error', title: t('personal.apiKeys.failed') });
    } finally {
      setBusy(false);
    }
  };
  const confirmRotate = async (): Promise<void> => {
    if (!rotating) return;
    setBusy(true);
    try {
      setRotated(await keysApi.rotate(rotating.id));
      setRotating(undefined);
      setLocal((value) => value + 1);
    } catch {
      toaster.show({ type: 'error', title: t('personal.apiKeys.failed') });
    } finally {
      setBusy(false);
    }
  };

  const mayCreate = state?.mayCreate ?? false;
  const sorted = useMemo(
    () =>
      [...(state?.keys ?? [])].sort(
        (a, b) => ORDER[healthOf(a)] - ORDER[healthOf(b)],
      ),
    [state, healthOf],
  );

  const expiryText = useCallback(
    (item: PersonalKey): string => {
      const left = daysUntil(item.expiresAt, now);
      if (left === undefined) return t('personal.apiKeys.never');
      if (left <= 0)
        return t('personal.apiKeys.expiredOn', {
          date: new Intl.DateTimeFormat(i18n.language, {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
          }).format(new Date(item.expiresAt ?? '')),
        });
      return t('personal.apiKeys.daysLeft', { count: left });
    },
    [t, i18n.language, now],
  );

  const columns = useMemo<ColumnDef<PersonalKey>[]>(
    () => [
      {
        id: 'name',
        size: 260,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('personal.apiKeys.columns.name')}
          />
        ),
        meta: {
          label: t('personal.apiKeys.columns.name'),
          wrap: true,
          minWidth: 200,
        },
        enableHiding: false,
        cell: ({ row }) => (
          <span className='flex items-center gap-3'>
            <IconTile
              icon={KeyRound}
              tone={HEALTH_TONE[healthOf(row.original)]}
              size={32}
            />
            <CellStack
              wrap='full'
              primary={
                <Link
                  to={encodeURIComponent(row.original.id)}
                  className='font-semibold hover:underline'
                >
                  {row.original.name}
                </Link>
              }
              secondary={
                // The first characters of the key, then a mark that more follows: a hint, not a cut name.
                <>
                  <span>{row.original.start ?? ''}</span>
                  <span aria-hidden>…</span>
                </>
              }
            />
          </span>
        ),
      },
      {
        id: 'health',
        accessorFn: (row) => ORDER[healthOf(row)],
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('personal.me.apiKeys.columns.health')}
          />
        ),
        meta: {
          label: t('personal.me.apiKeys.columns.health'),
          minWidth: 190,
        },
        cell: ({ row }) => {
          const health = healthOf(row.original);
          const calls = usage?.[row.original.id]?.total;
          return (
            <CellStack
              primary={
                <ToneChip tone={HEALTH_TONE[health]}>
                  {t(`personal.me.apiKeys.health.${health}`)}
                </ToneChip>
              }
              secondary={
                health === 'denied'
                  ? t('personal.me.apiKeys.deniedCount', {
                      count: deniedBy.get(row.original.id) ?? 0,
                    })
                  : health === 'ok' && calls !== undefined
                    ? t('personal.me.apiKeys.calls7', { count: calls })
                    : undefined
              }
            />
          );
        },
      },
      {
        id: 'permissions',
        accessorFn: (row) =>
          row.permissions ? countPermissions(row.permissions).actions : -1,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('personal.apiKeys.columns.permissions')}
          />
        ),
        meta: {
          label: t('personal.apiKeys.columns.permissions'),
          minWidth: 120,
        },
        cell: ({ row }) =>
          row.original.permissions
            ? t('personal.apiKeys.permissionCount', {
                count: countPermissions(row.original.permissions).actions,
              })
            : t('personal.apiKeys.sameAsMe'),
      },
      {
        id: 'expires',
        accessorFn: (row) => row.expiresAt ?? '9999',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('personal.apiKeys.columns.expires')}
          />
        ),
        meta: { label: t('personal.apiKeys.columns.expires'), minWidth: 120 },
        cell: ({ row }) => expiryText(row.original),
      },
      {
        id: 'lastUsed',
        accessorFn: (row) => row.lastUsedAt ?? '',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('personal.apiKeys.columns.lastUsed')}
          />
        ),
        meta: { label: t('personal.apiKeys.columns.lastUsed'), minWidth: 130 },
        cell: ({ row }) =>
          row.original.lastUsedAt
            ? agoText(row.original.lastUsedAt, i18n.language)
            : t('personal.apiKeys.neverUsedShort'),
      },
      {
        id: 'actions',
        header: '',
        enableHiding: false,
        enableSorting: false,
        meta: { label: '' },
        cell: ({ row }) => {
          const item = row.original;
          const health = healthOf(item);
          const reissue = {
            key: 'rotate',
            label: t('personal.me.apiKeys.reissue'),
            disabled: busy || !mayCreate,
            onClick: () => setRotating(item),
          };
          const revoke = {
            key: 'revoke',
            label: t('personal.apiKeys.revoke'),
            destructive: true,
            disabled: busy,
            onClick: () => setRevoking(item),
          };
          // The one button of a row with work: a key that ended or ends soon is re-issued, one nobody uses is revoked.
          const exposed =
            health === 'expired' || health === 'expiresSoon'
              ? mayCreate
                ? 'rotate'
                : 'revoke'
              : health === 'idle'
                ? 'revoke'
                : undefined;
          return (
            <RowActions
              label={t('personal.me.apiKeys.rowActions', { name: item.name })}
              exposed={exposed ? [exposed] : []}
              exposedVariant='outline'
              actions={[
                {
                  key: 'open',
                  label: t('personal.me.apiKeys.open'),
                  onClick: () => void navigate(encodeURIComponent(item.id)),
                },
                ...(mayCreate ? [reissue] : []),
                revoke,
              ]}
            />
          );
        },
      },
    ],
    [
      t,
      i18n.language,
      healthOf,
      usage,
      deniedBy,
      expiryText,
      busy,
      mayCreate,
      navigate,
    ],
  );

  if (failed && !state)
    return (
      <PageContainer className='max-w-4xl'>
        <PageHeader title={t('personal.apiKeys.title')} />
        <EmptyState
          icon={KeyRound}
          tone='slate'
          title={t('personal.apiKeys.loadFailed')}
          action={
            <Button
              variant='outline'
              onClick={() => setAttempt((value) => value + 1)}
            >
              {t('personal.apiKeys.retry')}
            </Button>
          }
        />
      </PageContainer>
    );
  if (!state) return <Loading />;

  const { keys } = state;
  const naming = (row: Denial): string => row.keyName ?? '';

  return (
    <PageContainer>
      <PageHeader
        title={
          <TitleWithScope
            title={t('personal.apiKeys.title')}
            scope={
              <ScopeChip
                rule={t('personal.me.apiKeys.scopeRule')}
                admin={{
                  path: '/settings/api-keys',
                  label: t('personal.me.apiKeys.scopeAdmin'),
                }}
              />
            }
          />
        }
        description={t('personal.apiKeys.lead')}
        // One main button per page: when a suggestion is shown it carries the main button, and "Khoá mới" steps back.
        primaryAction={
          mayCreate && !suggestion
            ? {
                label: t('personal.apiKeys.new'),
                icon: Plus,
                render: <Link to='create' />,
              }
            : undefined
        }
        actions={
          mayCreate && suggestion ? (
            <Button
              variant='outline'
              className='pointer-coarse:min-h-11'
              render={<Link to='create' />}
              nativeButton={false}
            >
              <Plus aria-hidden />
              {t('personal.apiKeys.new')}
            </Button>
          ) : undefined
        }
      />
      {suggestion?.suggestion ? (
        <Suggestion
          id={`apikey.${suggestion.keyId}.${suggestion.suggestion.action}`}
          headline={t('personal.me.apiKeys.denialHeadline', {
            name: naming(suggestion),
            count: suggestion.count,
            route: suggestion.route,
          })}
          effect={t('personal.me.apiKeys.denialEffect', {
            action: suggestion.suggestion.action,
            resource: suggestion.suggestion.resource.id,
          })}
          primary={{
            label: t('personal.me.apiKeys.addPermission'),
            busy,
            onClick: () => void addPermission(suggestion),
          }}
          more={suggestions.length - 1}
          onMore={() => undefined}
        />
      ) : null}
      {keys.length === 0 ? (
        <EmptyState
          icon={KeyRound}
          tone='blue'
          title={
            mayCreate
              ? t('personal.apiKeys.empty')
              : t('personal.apiKeys.emptyCannotCreate')
          }
          description={
            mayCreate ? (
              <>
                <span className='block'>
                  {`${t('personal.apiKeys.emptyText')} ${t('personal.me.apiKeys.emptyExample')}`}
                </span>
                <CeilingLine />
              </>
            ) : undefined
          }
          action={
            mayCreate ? (
              <Button render={<Link to='create' />} nativeButton={false}>
                <Plus aria-hidden />
                {t('personal.apiKeys.first')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <DataTable<PersonalKey>
          tableId='me.apiKeys'
          columns={columns}
          data={sorted}
          getRowId={(item) => item.id}
          pagination={false}
          renderCard={(row, card) => (
            <div
              data-testid='api-key-row'
              className='bg-card flex flex-col gap-2 rounded-lg border p-3'
            >
              <span className='flex items-center gap-2'>
                <IconTile
                  icon={KeyRound}
                  tone={HEALTH_TONE[healthOf(row.original)]}
                  size={32}
                />
                <Link
                  to={encodeURIComponent(row.original.id)}
                  className='text-14 flex min-w-0 flex-1 items-center font-semibold break-words hover:underline pointer-coarse:min-h-11'
                >
                  {row.original.name}
                </Link>
                <ToneChip tone={HEALTH_TONE[healthOf(row.original)]}>
                  {t(`personal.me.apiKeys.health.${healthOf(row.original)}`)}
                </ToneChip>
              </span>
              <span className='text-12 text-muted-foreground'>
                {expiryText(row.original)}
              </span>
              {card.actions}
            </div>
          )}
        />
      )}
      {!mayCreate && keys.length > 0 ? (
        <p className='text-14 text-muted-foreground'>
          {t('personal.apiKeys.cannotCreate')}
        </p>
      ) : null}

      <ConfirmDialog
        open={revoking !== undefined}
        onClose={() => setRevoking(undefined)}
        title={t('personal.apiKeys.revokeTitle', {
          name: revoking?.name ?? '',
        })}
        lead={<TileLead icon={Trash2} tone='rose' />}
        description={t('personal.apiKeys.revokeText')}
        confirmLabel={t('personal.apiKeys.revoke')}
        pendingLabel={t('personal.apiKeys.revoking')}
        busy={busy}
        onConfirm={() => void confirmRevoke()}
        note={t('personal.apiKeys.cannotUndo')}
      />
      <ConfirmDialog
        open={rotating !== undefined}
        onClose={() => setRotating(undefined)}
        title={t('personal.apiKeys.rotateTitle', {
          name: rotating?.name ?? '',
        })}
        lead={<TileLead icon={RefreshCw} tone='blue' />}
        description={t('personal.apiKeys.rotateText')}
        confirmLabel={t('personal.apiKeys.rotate')}
        pendingLabel={t('personal.apiKeys.rotating')}
        tone='neutral'
        busy={busy}
        onConfirm={() => void confirmRotate()}
      />
      <RotatedDialog created={rotated} onClose={() => setRotated(undefined)} />
    </PageContainer>
  );
}

/**
 * The true sentence of the empty screen (ca-nhan-v4, 04-api-key-trong): "Với vai trò …, khoá làm được tối đa: Kế toán
 * (Xem, Lập)". It is built from the person's roles (`me/profile`) and modules (`me/access`) and shows nothing until both
 * are read, so it never says a thing the server did not.
 */
function CeilingLine(): ReactElement | null {
  const { t } = useTranslation();
  const title = useTitle();
  const profile = useFigure<{
    roles: readonly {
      key: string;
      title?: string | { key: string; ns?: string };
    }[];
  }>('me/profile');
  const access = useFigure<{
    unrestricted: boolean;
    modules: readonly AccessModule[];
  }>('me/access');
  if (!profile.data || !access.data) return null;
  const roles = profile.data.roles.map((role) => title(role.title, role.key));
  if (roles.length === 0) return null;
  const parts = access.data.unrestricted
    ? []
    : ceilingParts(access.data.modules).map(
        (part) =>
          `${t(`docs.subsystems.${part.module}`, { defaultValue: part.module })} (${part.classes
            .map((name) => t(`personal.me.apiKeys.create.cls.${name}`))
            .join(', ')})`,
      );
  if (!access.data.unrestricted && parts.length === 0) return null;
  return (
    <span data-testid='key-ceiling' className='mt-2 block text-xs'>
      {access.data.unrestricted
        ? t('personal.me.apiKeys.create.emptyCeilingAdmin', {
            roles: roles.join(', '),
          })
        : t('personal.me.apiKeys.create.emptyCeiling', {
            roles: roles.join(', '),
            modules: parts.join(', '),
          })}
    </span>
  );
}
