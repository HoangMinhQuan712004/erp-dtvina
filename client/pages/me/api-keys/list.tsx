import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { KeyRound, Plus, RefreshCw, Settings, Trash2 } from 'lucide-react';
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
import { useFigure } from '../use-figure.js';
import { personalWorkChanged } from '../use-personal-work.js';
import { useTitle } from '../../settings/permissions/data.js';
import { classOf, type GrantableEntry } from './create-model.js';
import { RotatedDialog } from './rotated-dialog.js';
import {
  countPermissions,
  EXPIRES_SOON_DAYS,
  keyState,
  useKeysApi,
  type CreatedKey,
  type KeyState,
  type PersonalKey,
} from './shared.js';

/**
 * Personal settings › API key (mock `storage/ui-workflow/qt-bo-o/mau-ca-nhan/cn-5`, approved 25/12/2026). It replaces
 * the API keys plugin's personal list at the same route (`client/route-overrides.ts`) and reads the same `/api/apiKeys`
 * routes. A row says what the key may do, when it was last used and how long it has; a key refused in the last 7 days
 * says so on its row, and pressing that adds exactly the missing permission (`GET me/apiKeyDenials`), which the server
 * offers only when the person holds it. The create and detail pages are the list's child routes and take its place.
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
  denied: 'orange',
  expired: 'rose',
  expiresSoon: 'orange',
  idle: 'orange',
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
  const [now, setNow] = useState(Date.now);
  const denials = useFigure<Denial[]>('me/apiKeyDenials', {
    query: { v: String(local + revision) },
  });
  const [adding, setAdding] = useState<Denial | undefined>();
  const { allows, named } = useAllows((state?.keys.length ?? 0) > 0);

  useEffect(() => {
    let active = true;
    keysApi.list().then(
      (result) => {
        if (active) {
          setFailed(false);
          setNow(Date.now());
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
  // The most frequent refusal of each key that one permission would settle.
  const fixes = useMemo(() => {
    const map = new Map<string, Denial>();
    for (const row of [...(denials.data ?? [])].sort(
      (a, b) => b.count - a.count,
    ))
      if (row.suggestion !== null && !map.has(row.keyId))
        map.set(row.keyId, row);
    return map;
  }, [denials.data]);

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
      setAdding(undefined);
      personalWorkChanged();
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

  const expiry = useCallback(
    (item: PersonalKey): ReactElement => {
      const left = daysUntil(item.expiresAt, now);
      if (left === undefined)
        return <ToneChip tone='slate'>{t('personal.apiKeys.never')}</ToneChip>;
      if (left <= 0)
        return (
          <ToneChip tone='rose'>
            {t('personal.apiKeys.expiredOn', {
              date: new Intl.DateTimeFormat(i18n.language, {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              }).format(new Date(item.expiresAt ?? '')),
            })}
          </ToneChip>
        );
      return (
        <ToneChip tone={left <= EXPIRES_SOON_DAYS ? 'orange' : 'green'}>
          {t('personal.apiKeys.daysLeft', { count: left })}
        </ToneChip>
      );
    },
    [t, i18n.language, now],
  );

  const refused = useCallback(
    (item: PersonalKey): ReactElement | null => {
      const count = deniedBy.get(item.id);
      if (!count) return null;
      const fix = item.permissions === null ? undefined : fixes.get(item.id);
      const text = t('personal.me.apiKeys.deniedCount', { count });
      return fix ? (
        <button
          type='button'
          onClick={() => setAdding(fix)}
          className='text-13 text-tone-orange-foreground flex min-h-8 items-center text-left font-semibold underline underline-offset-2 pointer-coarse:min-h-11'
        >
          {text}
        </button>
      ) : (
        <span className='text-13 text-tone-orange-foreground font-semibold'>
          {text}
        </span>
      );
    },
    [t, deniedBy, fixes],
  );

  const lastUsed = useCallback(
    (item: PersonalKey): string =>
      item.lastUsedAt
        ? agoText(item.lastUsedAt, i18n.language)
        : t('personal.apiKeys.neverUsedShort'),
    [t, i18n.language],
  );

  const columns = useMemo<ColumnDef<PersonalKey>[]>(
    () => [
      {
        id: 'name',
        size: 260,
        accessorFn: (row) => ORDER[healthOf(row)],
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('personal.me.apiKeys.columns.key')}
          />
        ),
        meta: {
          label: t('personal.me.apiKeys.columns.key'),
          wrap: true,
          minWidth: 220,
        },
        enableHiding: false,
        cell: ({ row }) => (
          // The padding is equal above and below, so two lines stand in the middle of the row.
          <span className='flex items-center gap-3 py-1'>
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
                  className='text-primary font-semibold hover:underline'
                >
                  {row.original.name}
                </Link>
              }
              secondary={
                // The first characters of the key, then a mark that more follows: a hint, not a cut name.
                <span className='font-normal'>
                  {row.original.start ?? ''}
                  <span aria-hidden>…</span>
                </span>
              }
            />
          </span>
        ),
      },
      {
        id: 'permissions',
        accessorFn: (row) =>
          row.permissions ? countPermissions(row.permissions).actions : -1,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('personal.me.apiKeys.columns.allows')}
          />
        ),
        meta: {
          label: t('personal.me.apiKeys.columns.allows'),
          wrap: true,
          minWidth: 220,
        },
        cell: ({ row }) => (
          <span className='flex flex-col items-start'>
            <span>{allows(row.original)}</span>
            {refused(row.original)}
          </span>
        ),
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
        cell: ({ row }) => lastUsed(row.original),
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
        meta: { label: t('personal.apiKeys.columns.expires'), minWidth: 130 },
        cell: ({ row }) => expiry(row.original),
      },
      {
        id: 'actions',
        header: '',
        enableHiding: false,
        enableSorting: false,
        meta: { label: '' },
        cell: ({ row }) => {
          const item = row.original;
          return (
            <RowActions
              label={t('personal.me.apiKeys.rowActions', { name: item.name })}
              exposed={[]}
              actions={[
                {
                  key: 'open',
                  label: t('personal.me.apiKeys.open'),
                  onClick: () => void navigate(encodeURIComponent(item.id)),
                },
                ...(mayCreate
                  ? [
                      {
                        key: 'rotate',
                        label: t('personal.me.apiKeys.reissue'),
                        disabled: busy,
                        onClick: () => setRotating(item),
                      },
                    ]
                  : []),
                {
                  key: 'revoke',
                  label: t('personal.apiKeys.revoke'),
                  destructive: true,
                  disabled: busy,
                  onClick: () => setRevoking(item),
                },
              ]}
            />
          );
        },
      },
    ],
    [t, healthOf, allows, refused, lastUsed, expiry, busy, mayCreate, navigate],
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

  return (
    <div className='@container flex w-full flex-col gap-[18px] p-3.5 @[640px]:px-[29px] @[640px]:py-[22px]'>
      <h1 className='sr-only'>{t('personal.apiKeys.title')}</h1>
      <KeysBanner mayCreate={mayCreate} />
      <section aria-label={t('personal.me.apiKeys.held')} className='min-w-0'>
        <h2 className='text-16 mb-2 font-semibold tracking-tight @[640px]:text-[14.5px]'>
          {t('personal.me.apiKeys.held')}
        </h2>
        {keys.length === 0 ? (
          <p className='bg-card text-muted-foreground text-14 rounded-[14px] border px-4 py-5'>
            {t('personal.apiKeys.empty')}
          </p>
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
                <span className='flex items-center gap-3'>
                  <IconTile
                    icon={KeyRound}
                    tone={HEALTH_TONE[healthOf(row.original)]}
                    size={32}
                  />
                  <Link
                    to={encodeURIComponent(row.original.id)}
                    className='text-14 text-primary flex min-w-0 flex-1 items-center font-semibold break-words hover:underline pointer-coarse:min-h-11'
                  >
                    {row.original.name}
                  </Link>
                  {card.actions}
                </span>
                <span className='text-14'>{allows(row.original)}</span>
                {refused(row.original)}
                <span className='text-13 text-muted-foreground flex flex-wrap items-center justify-between gap-2'>
                  <span>
                    {t('personal.apiKeys.columns.lastUsed')}:{' '}
                    {lastUsed(row.original)}
                  </span>
                  {expiry(row.original)}
                </span>
              </div>
            )}
          />
        )}
      </section>
      {!mayCreate ? (
        <p className='text-14 text-muted-foreground'>
          {t('personal.apiKeys.cannotCreate')}
        </p>
      ) : null}

      <ConfirmDialog
        open={adding !== undefined}
        onClose={() => setAdding(undefined)}
        title={t('personal.me.apiKeys.denialHeadline', {
          name: adding?.keyName ?? '',
          count: adding?.count ?? 0,
          route: adding?.route ?? '',
        })}
        lead={<TileLead icon={KeyRound} tone='orange' />}
        description={t('personal.me.apiKeys.denialEffect', {
          action: t(
            `personal.me.apiKeys.verb.${classOf(adding?.suggestion?.action ?? '')}`,
          ),
          resource: named(adding?.suggestion?.resource.id ?? ''),
        })}
        confirmLabel={t('personal.me.apiKeys.addPermission')}
        tone='neutral'
        busy={busy}
        onConfirm={() => {
          if (adding) void addPermission(adding);
        }}
      />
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
    </div>
  );
}

interface Grantable {
  readonly grants: readonly GrantableEntry[];
}

/** What a key may do in words: "Xem Mặt hàng, Kho. Lập hoặc sửa Báo giá". */
function useAllows(wanted: boolean): {
  readonly allows: (key: PersonalKey) => string;
  /** The person's word for a resource; its id when the server offers none. */
  readonly named: (id: string) => string;
} {
  const { t } = useTranslation();
  const title = useTitle();
  const grantable = useFigure<Grantable>('apiKeys/grantable', {
    skip: !wanted,
  });
  const names = useMemo(
    () =>
      new Map(
        (grantable.data?.grants ?? []).map((entry) => [
          entry.resource.id,
          title(
            (entry.title ?? undefined) as Parameters<typeof title>[0],
            entry.resource.id,
          ),
        ]),
      ),
    [grantable.data, title],
  );
  const named = useCallback((id: string) => names.get(id) ?? id, [names]);
  const allows = useCallback(
    (key: PersonalKey): string => {
      if (!key.permissions) return t('personal.apiKeys.sameAsMe');
      const parts = (['view', 'write', 'delete', 'other'] as const).flatMap(
        (kind) => {
          const found = key.permissions?.grants.filter((grant) =>
            grant.actions.some((entry) => classOf(entry.action) === kind),
          );
          if (!found?.length) return [];
          const known = found.flatMap(
            (grant) => names.get(grant.resource.id) ?? [],
          );
          const shown = known.slice(0, 3);
          const rest = found.length - shown.length;
          const list = [
            ...shown,
            ...(rest ? [t('personal.me.apiKeys.more', { count: rest })] : []),
          ].join(', ');
          return [`${t(`personal.me.apiKeys.verb.${kind}`)} ${list}`];
        },
      );
      return parts.join('. ');
    },
    [t, names],
  );
  return { allows, named };
}

function KeysBanner({
  mayCreate,
}: {
  readonly mayCreate: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section className='from-tone-teal-surface to-tone-blue-surface flex items-center gap-4 overflow-hidden rounded-[14px] border bg-linear-to-r px-4 py-4 @[640px]:min-h-[140px] @[640px]:px-6'>
      <div className='min-w-0 flex-1'>
        <p className='text-[20px] leading-tight font-bold tracking-tight @[640px]:text-[22px]'>
          {t('personal.me.apiKeys.bannerTitle')}
        </p>
        <p className='text-muted-foreground mt-1 text-[15px] @[640px]:text-14'>
          {t('personal.me.apiKeys.bannerText')}
        </p>
        {mayCreate ? (
          <div className='mt-3 flex flex-col @[640px]:flex-row'>
            <Button
              className='h-[46px] gap-2 rounded-[9px] px-3.5 font-semibold @[640px]:h-[36px] pointer-coarse:h-11'
              render={<Link to='create' />}
              nativeButton={false}
            >
              <Plus aria-hidden />
              {t('personal.apiKeys.new')}
            </Button>
          </div>
        ) : null}
      </div>
      <svg
        aria-hidden
        viewBox='0 0 390 90'
        className='text-primary/60 mr-6 hidden h-[86px] w-[372px] shrink-0 @[860px]:block'
        fill='none'
        stroke='currentColor'
        strokeWidth='2'
        strokeLinecap='round'
        strokeLinejoin='round'
      >
        <rect
          x='2'
          y='10'
          width='88'
          height='62'
          rx='8'
          className='fill-card'
        />
        <path d='M2 28h88M11 19h4M22 19h4M16 60l18-20 12 9 26-13' />
        <path d='M102 44h52M232 44h50' strokeDasharray='6 5' />
        <path d='m276 38 8 6-8 6' />
        <circle cx='174' cy='44' r='18' className='fill-card' />
        <circle cx='174' cy='44' r='7' />
        <path d='M192 44h42M214 44v11M228 44v11' />
        <rect
          x='298'
          y='2'
          width='88'
          height='80'
          rx='10'
          className='fill-card'
        />
        <Settings x='318' y='18' width='48' height='48' strokeWidth='1.2' />
      </svg>
    </section>
  );
}
