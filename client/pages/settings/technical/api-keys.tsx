import { midSentence, slashed } from '#lib/day-text';
import { copyText, useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  CopyIcon,
  KeyRoundIcon,
  PlusIcon,
  ShieldCheckIcon,
  UserRoundIcon,
  UsersRoundIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link, Outlet, useNavigate, useOutlet } from 'react-router';

import { CellStack, DataTable, DataTableSearch } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { buttonVariants } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { usePageSearchParams } from '#hooks/use-page-search';
import { cn } from 'cn';

import { SettingsModulePage } from '../settings-module-page.js';
import { ConfirmAction, SettingsError } from '../shared.js';
import { DayBars } from './day-bars.js';
import { DetailSheet, Facts } from './detail-sheet.js';
import { agoText, clockText, daysUntil } from './format.js';
import {
  findings,
  grantCount,
  MEMBER_KEYS_PATH,
  memberKeyRow,
  type MemberKey,
  objectCount,
  statusOf,
  SYSTEM_KEYS_PATH,
  type KeyStatus,
  type SystemKey,
} from './api-keys-model.js';
import { StatusLine } from './status-line.js';
import type { VerdictLevel } from './verdict.js';

const TONES: Readonly<
  Record<KeyStatus, 'success' | 'warning' | 'danger' | 'neutral'>
> = {
  active: 'success',
  soon: 'warning',
  expired: 'danger',
  off: 'neutral',
};

const KEYS = { type: 'settings', id: 'apiKeys' } as const;
const PAGE_SIZE = 100;
const USAGE_PATH = '/technicalFigures/apiKeys';

/** What `GET /api/technicalFigures/apiKeys` answers: the calls each system key made, today first. */
interface KeyUsage {
  readonly days: number;
  readonly keys: Readonly<
    Record<string, { readonly days: readonly number[]; readonly total: number }>
  >;
}

/** "18:12 hôm nay", or "28/10, 45 ngày trước" for another day. */
function useLastUsed(): (iso: string) => string {
  const { t, i18n } = useTranslation();
  return (iso) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    if (date.toDateString() === new Date().toDateString())
      return t('technical.keys.v3.todayAt', {
        time: new Intl.DateTimeFormat(i18n.language, {
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(date),
      });
    return t('technical.keys.v3.dayAgo', {
      date: slashed(
        new Intl.DateTimeFormat(i18n.language, {
          day: '2-digit',
          month: '2-digit',
        }).format(date),
      ),
      ago: midSentence(agoText(iso, i18n.language)),
    });
  };
}

/**
 * The page of `/settings/api-keys` and of its children. The plugin's create, detail, members and rules pages are CHILD
 * routes of this one, so they draw inside this component's `<Outlet>`: an override that returned only the list left
 * "Tạo API key" opening `/settings/api-keys/create` with nothing on it (UI audit 2026-12-13). Like the plugin's own
 * page, it hands the children a `reload`; the list remounts and reads again when the child goes back, so it has
 * nothing to reload.
 */
export default function ApiKeysPage(): ReactElement {
  const outlet = useOutlet();
  if (outlet) return <Outlet context={noReload} />;
  return <ApiKeysList />;
}

const noReload = { reload: () => undefined } as const;

/**
 * System settings → API key, the list (docs/design/lam-lai-ky-thuat.md, mục 6). It replaces the plugin's list page through
 * `routeComponentOverrides` (`@nocobase/app-plugin-api-keys:apiKeysSystem`, client/route-overrides.ts) and reads the
 * plugin's own `GET /api/systemApiKeys`. A row opens a drawer with the quick things (disable, new value, revoke); the
 * plugin's detail page, where the permissions are edited, stays and is one button away. The create page, key rules and
 * the members' keys stay the plugin's.
 */
function ApiKeysList(): ReactElement {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = usePageSearchParams();
  const manage = useCan({ resource: KEYS, action: 'manage' }).can;
  const [query, setQuery] = useState('');
  const read = useListData<{ data: SystemKey[]; meta: { total: number } }>(
    `${SYSTEM_KEYS_PATH}?pageSize=${PAGE_SIZE}`,
    { keepPreviousData: true },
  );
  // The members' keys too: this page lists every key of the system with its owner, and a key made on /me/api-keys is a
  // member's key, which `GET /api/systemApiKeys` never returns (it was always empty for them, UI audit 2026-12-13). A
  // refusal or a failure of this second read leaves the system keys on screen.
  const members = useListData<{ data: MemberKey[]; meta: { total: number } }>(
    `${MEMBER_KEYS_PATH}?pageSize=${PAGE_SIZE}`,
    { keepPreviousData: true },
  );
  const systemKeys = useMemo(() => read.data?.data ?? [], [read.data]);
  const keys = useMemo(
    () => [...systemKeys, ...(members.data?.data ?? []).map(memberKeyRow)],
    [systemKeys, members.data],
  );
  // The week's calls of each key; the table is drawn without them until they arrive, and stays whole if they never do.
  const usage = useListData<{ data: KeyUsage }>(
    `${USAGE_PATH}?ids=${systemKeys.map((key) => key.id).join(',')}`,
    { keepPreviousData: true, active: systemKeys.length > 0 },
  );
  const lastUsedText = useLastUsed();
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const found = needle
      ? keys.filter((key) =>
          `${key.name} ${key.owner?.name ?? ''}`.toLowerCase().includes(needle),
        )
      : keys;
    // What an administrator opens this for: the keys that need a look come first (expired, about to expire, able to do
    // nothing, not used for a month), the rest keep the server's order.
    const rank = new Map(
      findings(found).map(({ key }, index) => [key.identityId, index]),
    );
    return [...found].sort(
      (a, b) =>
        (rank.get(a.identityId) ?? 1e9) - (rank.get(b.identityId) ?? 1e9),
    );
  }, [keys, query]);
  const selected = keys.find((key) => key.identityId === params.get('key'));
  const close = () =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('key');
        return next;
      },
      { replace: false },
    );
  const open = (key: SystemKey) => {
    // A member's key has no drawer here: the plugin's members page shows it and revokes it.
    if (key.personal) {
      void navigate(`members?keyId=${encodeURIComponent(key.id)}`);
      return;
    }
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('key', key.identityId);
      return next;
    });
  };

  const dayName = (back: number): string =>
    back === 0
      ? t('technical.keys.v3.today')
      : new Intl.DateTimeFormat(i18n.language, {
          day: '2-digit',
          month: '2-digit',
        }).format(Date.now() - back * 86_400_000);
  const problemOf = useMemo(
    () => new Map(findings(keys).map(({ key, problem }) => [key.id, problem])),
    [keys],
  );
  const columns: ColumnDef<SystemKey>[] = [
    {
      id: 'name',
      header: t('technical.keys.v3.colKey'),
      // The name column is the one that gives way (wraps) and never below 16rem: the key's tile, its name, who it is for
      // and what to do about it (UI audit 2026-12-13: the owner line was cut at 1024 and 768).
      meta: { wrap: true, minWidth: 256 },
      accessorFn: (key) => key.name,
      cell: ({ row }) => {
        const key = row.original;
        const problem = problemOf.get(key.id);
        return (
          <span className='flex min-w-0 items-start gap-3'>
            <IconTile
              icon={KeyRoundIcon}
              tone={
                problem === 'expired'
                  ? 'rose'
                  : problem
                    ? 'amber'
                    : key.enabled
                      ? 'blue'
                      : 'slate'
              }
              size={32}
            />
            <span className='flex min-w-0 flex-col gap-1'>
              <CellStack
                wrap
                primary={key.name}
                secondary={
                  key.description
                    ? t('technical.keys.v3.usedFor', { text: key.description })
                    : key.managedBy
                      ? t('technical.keys.managed', {
                          title: key.managedBy.title,
                        })
                      : key.owner
                        ? t('technical.keys.owner', { name: key.owner.name })
                        : t('technical.keys.noOwner')
                }
              />
              {problem ? (
                <span
                  className={cn(
                    'text-xs break-words whitespace-normal',
                    problem === 'expired'
                      ? 'text-destructive'
                      : 'text-(--status-warning)',
                  )}
                >
                  {t(`technical.keys.v3.consequence.${problem}`)}
                </span>
              ) : null}
            </span>
          </span>
        );
      },
    },
    {
      id: 'can',
      header: t('technical.keys.v3.colCan'),
      // A column with a `fitWidth` is never squeezed under what its text needs: at 768 the table scrolls sideways
      // instead (before this, "Chưa có quyền nào" was cut to 96px and its row grew to 132px).
      meta: { fitWidth: 190 },
      accessorFn: (key) => grantCount(key),
      cell: ({ row }) => <Can keyRow={row.original} />,
    },
    {
      id: 'lastUsed',
      header: t('technical.keys.v3.colLast'),
      meta: { fitWidth: 150 },
      accessorFn: (key) => key.lastUsedAt ?? '',
      cell: ({ row }) =>
        row.original.lastUsedAt
          ? lastUsedText(row.original.lastUsedAt)
          : t('technical.keys.neverUsed'),
    },
    {
      id: 'week',
      header: t('technical.keys.v3.colWeek'),
      enableSorting: false,
      // 7 bars of 6px with 2px gaps = 54px; kept although the bars carry no text.
      meta: { fitWidth: 60, minWidth: 60 },
      cell: ({ row }) => {
        const week = usage.data?.data.keys[row.original.id];
        return week ? (
          <DayBars
            days={week.days}
            label={t('technical.keys.v3.weekLabel', { total: week.total })}
            titleOf={(back, count) =>
              t('technical.keys.v3.barTitle', { when: dayName(back), count })
            }
          />
        ) : (
          <span className='text-muted-foreground'>
            {t('technical.keys.v3.noWeek')}
          </span>
        );
      },
    },
    {
      id: 'expires',
      header: t('technical.keys.v3.colExpires'),
      meta: { fitWidth: 140 },
      accessorFn: (key) => key.expiresAt ?? '',
      cell: ({ row }) => <Expiry keyRow={row.original} />,
    },
    {
      id: 'status',
      header: t('technical.keys.v3.colStatus'),
      meta: { fitWidth: 130 },
      accessorFn: (key) => statusOf(key),
      cell: ({ row }) => <KeyBadge keyRow={row.original} />,
    },
    {
      id: 'actions',
      header: () => <span className='sr-only'>{t('settings.actions')}</span>,
      enableSorting: false,
      // The "Xem và xử lý" button is 109px wide; the column was 54px at 768 and the button lay over its neighbour.
      meta: { fitWidth: 140 },
      cell: ({ row }) =>
        problemOf.has(row.original.id) ? (
          <RowActions
            label={`${t('technical.keys.v3.act')}: ${row.original.name}`}
            exposed={['open']}
            actions={[
              {
                key: 'open',
                label: t('technical.keys.v3.act'),
                onClick: () => open(row.original),
              },
            ]}
          />
        ) : null,
    },
  ];

  return (
    <SettingsModulePage
      title={t('technical.keys.title')}
      description={t('technical.keys.v3.description')}
      icon={KeyRoundIcon}
      ownPage
      primaryAction={
        manage
          ? {
              label: t('technical.keys.create'),
              icon: PlusIcon,
              onClick: () => void navigate('create'),
            }
          : undefined
      }
      actions={
        <span className='flex flex-wrap gap-2'>
          <Link
            to='members'
            className={cn(buttonVariants({ variant: 'outline' }))}
          >
            <UsersRoundIcon aria-hidden />
            {t('technical.keys.members')}
          </Link>
          <Link
            to='rules'
            className={cn(buttonVariants({ variant: 'outline' }))}
          >
            <ShieldCheckIcon aria-hidden />
            {t('technical.keys.rules')}
          </Link>
          <Link
            to='/me/api-keys'
            className={cn(buttonVariants({ variant: 'outline' }))}
          >
            <UserRoundIcon aria-hidden />
            {t('technical.keys.mine')}
          </Link>
        </span>
      }
    >
      <SettingsError error={read.error} retry={read.reload} />
      {!read.data && !read.error ? <Loading /> : null}
      {read.data ? (
        <div className='flex flex-col gap-4'>
          <KeysVerdict keys={keys} />
          <DataTable<SystemKey>
            tableId='settings.apiKeys.system'
            columns={columns}
            data={shown}
            getRowId={(key) => key.identityId}
            pagination={false}
            actionsColumnId={null}
            onRowClick={(row) => open(row.original)}
            search={
              <div className='w-full sm:w-80'>
                <DataTableSearch
                  value={query}
                  onSearch={setQuery}
                  label={t('technical.keys.search')}
                  placeholder={t('technical.keys.search')}
                />
              </div>
            }
            emptyState={
              <EmptyState
                icon={KeyRoundIcon}
                tone='amber'
                title={t('technical.keys.emptyTitle')}
              />
            }
            renderCard={(row) => (
              <KeyCard keyRow={row.original} onOpen={open} />
            )}
          />
        </div>
      ) : null}
      <KeySheet
        keyRow={selected}
        manage={manage}
        onClose={close}
        onChanged={read.reload}
      />
    </SettingsModulePage>
  );
}

function KeysVerdict({
  keys,
}: {
  readonly keys: readonly SystemKey[];
}): ReactElement | null {
  const { t } = useTranslation();
  const problems = useMemo(() => findings(keys), [keys]);
  const active = keys.filter((key) => key.enabled).length;
  // With no key the empty table below says the same; a second banner would repeat it.
  if (!keys.length) return null;
  const level: VerdictLevel = !problems.length
    ? 'ok'
    : problems[0].problem === 'expired'
      ? 'down'
      : 'warn';
  // The rows say which key and what to do; this line only counts.
  return (
    <StatusLine level={level}>
      {problems.length
        ? t('technical.keys.v3.verdictMixed', {
            look: problems.length,
            ok: Math.max(0, active - problems.length),
          })
        : t('technical.keys.verdict.ok', { count: active })}
    </StatusLine>
  );
}

function Can({ keyRow }: { readonly keyRow: SystemKey }): ReactElement {
  const { t } = useTranslation();
  const grants = grantCount(keyRow);
  if (keyRow.sameAsMember)
    return <span>{t('technical.keys.sameAsMember')}</span>;
  return grants ? (
    <span>
      {t('technical.keys.grants', {
        count: grants,
        things: objectCount(keyRow),
      })}
    </span>
  ) : (
    <span className='text-(--status-warning)'>
      {t('technical.keys.noGrants')}
    </span>
  );
}

function KeyBadge({ keyRow }: { readonly keyRow: SystemKey }): ReactElement {
  const { t } = useTranslation();
  const status = statusOf(keyRow);
  return (
    <StatusBadge dot={false} tone={TONES[status]} size='sm'>
      {t(`technical.keys.statuses.${status}`)}
    </StatusBadge>
  );
}

function Expiry({ keyRow }: { readonly keyRow: SystemKey }): ReactElement {
  const { t } = useTranslation();
  const days = daysUntil(keyRow.expiresAt);
  if (days === undefined)
    return <span>{t('technical.keys.neverExpires')}</span>;
  return (
    <span>
      {days <= 0
        ? t('technical.keys.expiredAgo', { count: -days })
        : t('technical.keys.daysLeft', { count: days })}
    </span>
  );
}

function KeyCard({
  keyRow,
  onOpen,
}: {
  readonly keyRow: SystemKey;
  readonly onOpen: (key: SystemKey) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const grants = grantCount(keyRow);
  return (
    <button
      type='button'
      onClick={() => onOpen(keyRow)}
      className='flex w-full flex-col gap-2 rounded-lg border bg-card p-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
    >
      <span className='flex flex-wrap items-center justify-between gap-2'>
        <span className='font-semibold break-all'>{keyRow.name}</span>
        <KeyBadge keyRow={keyRow} />
      </span>
      <span className='text-muted-foreground'>
        {keyRow.sameAsMember
          ? t('technical.keys.sameAsMember')
          : grants
            ? t('technical.keys.grantsShort', { count: grants })
            : t('technical.keys.noGrants')}
        {', '}
        {keyRow.lastUsedAt
          ? midSentence(agoText(keyRow.lastUsedAt, i18n.language) ?? '')
          : t('technical.keys.neverUsed')}
        {', '}
        <Expiry keyRow={keyRow} />
      </span>
    </button>
  );
}

function KeySheet({
  keyRow,
  manage,
  onClose,
  onChanged,
}: {
  readonly keyRow: SystemKey | undefined;
  readonly manage: boolean;
  readonly onClose: () => void;
  readonly onChanged: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState<'rotate' | 'toggle' | 'revoke' | null>(null);
  const [asking, setAsking] = useState(false);
  // The new value shows once, here, and is forgotten when the drawer closes.
  const [secret, setSecret] = useState<string | null>(null);
  const run = async (
    kind: 'rotate' | 'toggle' | 'revoke',
    send: () => Promise<unknown>,
    done: string,
  ) => {
    setBusy(kind);
    try {
      await send();
      toaster.show({ type: 'success', title: t(done) });
      onChanged();
    } catch {
      toaster.show({ type: 'error', title: t('technical.keys.failed') });
    } finally {
      setBusy(null);
    }
  };
  const id = keyRow?.identityId;
  const status = keyRow ? statusOf(keyRow) : 'off';
  const close = () => {
    setSecret(null);
    setAsking(false);
    onClose();
  };
  return (
    <>
      <DetailSheet
        open={Boolean(keyRow)}
        onClose={close}
        title={keyRow?.name ?? ''}
        badge={keyRow ? <KeyBadge keyRow={keyRow} /> : null}
        actions={
          keyRow && manage && !keyRow.managedBy ? (
            <>
              <PendingButton
                variant='outline'
                busy={busy === 'rotate'}
                onClick={() =>
                  void run(
                    'rotate',
                    async () => {
                      const response = await api.request<{
                        data: { secret?: string };
                      }>({
                        path: `${SYSTEM_KEYS_PATH}/${id}/rotate`,
                        method: 'POST',
                        json: {},
                      });
                      setSecret(response.data?.secret ?? null);
                    },
                    'technical.keys.rotated',
                  )
                }
              >
                {t('technical.keys.rotate')}
              </PendingButton>
              <PendingButton
                variant='outline'
                busy={busy === 'toggle'}
                onClick={() =>
                  void run(
                    'toggle',
                    () =>
                      api.request({
                        path: `${SYSTEM_KEYS_PATH}/${id}/${status === 'off' ? 'enable' : 'disable'}`,
                        method: 'POST',
                        json: {},
                      }),
                    status === 'off'
                      ? 'technical.keys.enabledDone'
                      : 'technical.keys.disabledDone',
                  )
                }
              >
                {status === 'off'
                  ? t('technical.keys.enable')
                  : t('technical.keys.disable')}
              </PendingButton>
              <PendingButton
                variant='destructive'
                busy={busy === 'revoke'}
                onClick={() => setAsking(true)}
              >
                {t('technical.keys.revoke')}
              </PendingButton>
            </>
          ) : null
        }
      >
        {keyRow ? (
          <>
            {secret ? (
              <div
                role='alert'
                className='flex flex-col gap-2 rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) p-3'
              >
                <p className='font-medium'>{t('technical.keys.secretTitle')}</p>
                <code className='rounded bg-background p-2 font-mono text-xs break-all'>
                  {secret}
                </code>
                <button
                  type='button'
                  className={cn(
                    buttonVariants({ variant: 'outline' }),
                    'self-start',
                  )}
                  onClick={() => {
                    void copyText(secret).then((ok) =>
                      toaster.show({
                        type: ok ? 'success' : 'error',
                        title: ok
                          ? t('technical.keys.copied')
                          : t('technical.common.copyFailed'),
                      }),
                    );
                  }}
                >
                  <CopyIcon aria-hidden />
                  {t('technical.keys.copy')}
                </button>
              </div>
            ) : null}
            {!grantCount(keyRow) ? (
              <p className='rounded-lg bg-(--status-warning-background) p-3 text-(--status-warning)'>
                {t('technical.keys.noGrantsHint')}
              </p>
            ) : null}
            <Facts
              items={[
                [
                  t('technical.keys.ownerLabel'),
                  keyRow.owner?.name ?? t('technical.keys.noOwnerShort'),
                ],
                [t('technical.keys.can'), <Can key='can' keyRow={keyRow} />],
                [
                  t('technical.keys.expires'),
                  <Expiry key='exp' keyRow={keyRow} />,
                ],
                [
                  t('technical.keys.lastUsed'),
                  keyRow.lastUsedAt
                    ? agoText(keyRow.lastUsedAt, i18n.language)
                    : t('technical.keys.neverUsed'),
                ],
                [
                  t('technical.keys.created'),
                  clockText(keyRow.createdAt, i18n.language),
                ],
                [
                  t('technical.keys.keyLabel'),
                  <code
                    key='k'
                    className='font-mono'
                  >{`${keyRow.start ?? ''}…`}</code>,
                ],
              ]}
            />
            <Link
              to={`${keyRow.identityId}`}
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'self-start',
              )}
            >
              {t('technical.keys.openPermissions')}
            </Link>
          </>
        ) : null}
      </DetailSheet>
      <ConfirmAction
        open={asking}
        title={t('technical.keys.revokeTitle', { name: keyRow?.name ?? '' })}
        description={t('technical.keys.revokeBody')}
        confirmLabel={t('technical.keys.revoke')}
        busy={busy === 'revoke'}
        onCancel={() => setAsking(false)}
        onConfirm={() =>
          void run(
            'revoke',
            async () => {
              await api.request({
                path: `${SYSTEM_KEYS_PATH}/${id}`,
                method: 'DELETE',
              });
              close();
            },
            'technical.keys.revoked',
          )
        }
      />
    </>
  );
}
