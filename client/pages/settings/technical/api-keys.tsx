import { copyText, useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { CopyIcon, KeyRoundIcon, PlusIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link, useNavigate } from 'react-router';

import { CellStack, DataTable, DataTableSearch } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
import { StatusBadge } from '#components/status-badge';
import { buttonVariants } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { usePageSearchParams } from '#hooks/use-page-search';
import { cn } from 'cn';

import { SettingsModulePage } from '../settings-module-page.js';
import { ConfirmAction, SettingsError } from '../shared.js';
import { DetailSheet, Facts } from './detail-sheet.js';
import { agoText, clockText, daysUntil } from './format.js';
import {
  findings,
  grantCount,
  objectCount,
  statusOf,
  SYSTEM_KEYS_PATH,
  type KeyStatus,
  type SystemKey,
} from './api-keys-model.js';
import { Verdict, type VerdictLevel } from './verdict.js';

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

/**
 * System settings → API key, the list (docs/design/lam-lai-ky-thuat.md, mục 6). It replaces the plugin's list page through
 * `routeComponentOverrides` (`@nocobase/app-plugin-api-keys:apiKeysSystem`, client/route-overrides.ts) and reads the
 * plugin's own `GET /api/systemApiKeys`. A row opens a drawer with the quick things (disable, new value, revoke); the
 * plugin's detail page, where the permissions are edited, stays and is one button away. The create page, key rules and
 * the members' keys stay the plugin's.
 */
export default function ApiKeysListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = usePageSearchParams();
  const manage = useCan({ resource: KEYS, action: 'manage' }).can;
  const [query, setQuery] = useState('');
  const read = useListData<{ data: SystemKey[]; meta: { total: number } }>(
    `${SYSTEM_KEYS_PATH}?pageSize=${PAGE_SIZE}`,
    { keepPreviousData: true },
  );
  const keys = useMemo(() => read.data?.data ?? [], [read.data]);
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle
      ? keys.filter((key) =>
          `${key.name} ${key.owner?.name ?? ''}`.toLowerCase().includes(needle),
        )
      : keys;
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
  const open = (key: SystemKey) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('key', key.identityId);
      return next;
    });

  const columns: ColumnDef<SystemKey>[] = [
    {
      id: 'name',
      header: t('technical.keys.name'),
      accessorFn: (key) => key.name,
      cell: ({ row }) => (
        <CellStack
          primary={row.original.name}
          secondary={
            row.original.managedBy
              ? t('technical.keys.managed', {
                  title: row.original.managedBy.title,
                })
              : row.original.owner
                ? t('technical.keys.owner', { name: row.original.owner.name })
                : t('technical.keys.noOwner')
          }
        />
      ),
    },
    {
      id: 'can',
      header: t('technical.keys.can'),
      accessorFn: (key) => grantCount(key),
      cell: ({ row }) => <Can keyRow={row.original} />,
    },
    {
      id: 'status',
      header: t('technical.keys.status'),
      accessorFn: (key) => statusOf(key),
      cell: ({ row }) => <KeyBadge keyRow={row.original} />,
    },
    {
      id: 'lastUsed',
      header: t('technical.keys.lastUsed'),
      accessorFn: (key) => key.lastUsedAt ?? '',
      cell: ({ row }) =>
        row.original.lastUsedAt
          ? agoText(row.original.lastUsedAt, i18n.language)
          : t('technical.keys.neverUsed'),
    },
    {
      id: 'expires',
      header: t('technical.keys.expires'),
      accessorFn: (key) => key.expiresAt ?? '',
      cell: ({ row }) => <Expiry keyRow={row.original} />,
    },
  ];

  return (
    <SettingsModulePage
      title={t('technical.keys.title')}
      description={t('technical.keys.description')}
      icon={KeyRoundIcon}
      layout='form'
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
            {t('technical.keys.members')}
          </Link>
          <Link
            to='rules'
            className={cn(buttonVariants({ variant: 'outline' }))}
          >
            {t('technical.keys.rules')}
          </Link>
          <Link
            to='/me/api-keys'
            className={cn(buttonVariants({ variant: 'outline' }))}
          >
            {t('technical.keys.mine')}
          </Link>
        </span>
      }
    >
      <SettingsError error={read.error} retry={read.reload} />
      {!read.data && !read.error ? <Loading /> : null}
      {read.data ? (
        <div className='flex flex-col gap-4'>
          <KeysVerdict keys={keys} onOpen={open} />
          <DataTable<SystemKey>
            tableId='settings.apiKeys.system'
            columns={columns}
            data={shown}
            getRowId={(key) => key.identityId}
            pagination={false}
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
                description={t('technical.keys.emptyDescription')}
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
  onOpen,
}: {
  readonly keys: readonly SystemKey[];
  readonly onOpen: (key: SystemKey) => void;
}): ReactElement {
  const { t } = useTranslation();
  const problems = useMemo(() => findings(keys), [keys]);
  const active = keys.filter((key) => key.enabled).length;
  if (!keys.length)
    return (
      <Verdict level='idle' title={t('technical.keys.verdict.none')}>
        {t('technical.keys.verdict.noneHint')}
      </Verdict>
    );
  const first = problems[0];
  const level: VerdictLevel = !first
    ? 'ok'
    : first.problem === 'expired'
      ? 'down'
      : 'warn';
  return (
    <Verdict
      level={level}
      title={
        first
          ? t('technical.keys.verdict.look', { count: problems.length })
          : t('technical.keys.verdict.ok', { count: active })
      }
      actions={
        first ? (
          <button
            type='button'
            className={buttonVariants({ variant: 'outline' })}
            onClick={() => onOpen(first.key)}
          >
            {t('technical.keys.verdict.open', { name: first.key.name })}
          </button>
        ) : undefined
      }
    >
      {first
        ? t(`technical.keys.problem.${first.problem}`, {
            name: first.key.name,
          })
        : t('technical.keys.verdict.okHint')}
    </Verdict>
  );
}

function Can({ keyRow }: { readonly keyRow: SystemKey }): ReactElement {
  const { t } = useTranslation();
  const grants = grantCount(keyRow);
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
    <StatusBadge tone={TONES[status]} size='sm'>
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
        {grants
          ? t('technical.keys.grantsShort', { count: grants })
          : t('technical.keys.noGrants')}
        {', '}
        {keyRow.lastUsedAt
          ? agoText(keyRow.lastUsedAt, i18n.language)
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
        description={t('technical.keys.sheetHint')}
        technical={
          keyRow ? (
            <Facts
              items={[
                [t('technical.keys.start'), `${keyRow.start ?? ''}...`],
                [t('technical.keys.serviceAccount'), keyRow.identityId],
                [
                  t('technical.keys.created'),
                  clockText(keyRow.createdAt, i18n.language),
                ],
              ]}
            />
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
            {manage && !keyRow.managedBy ? (
              <div className='flex flex-col gap-2 border-t pt-4'>
                <div className='flex flex-wrap gap-2'>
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
                </div>
                <p className='text-xs text-muted-foreground'>
                  {t('technical.keys.actionsHint')}
                </p>
              </div>
            ) : null}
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
