import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckIcon, FilesIcon, HardDriveIcon, XIcon } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { CellStack, DataTable } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
import { StatusBadge } from '#components/status-badge';
import { useListData } from '#hooks/use-list-data';
import { usePageSearchParams } from '#hooks/use-page-search';
import {
  SYSTEM_STATUS_PATH,
  type SystemStatus,
} from '#hooks/use-system-status';

import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { DetailSheet, Facts } from './detail-sheet.js';
import { agoText, bytesText, clockText } from './format.js';
import {
  checkPath,
  kindOf,
  STORAGE_PATH,
  stateOf,
  totals,
  usagesOf,
  verdictOf,
  type CheckResult,
  type Disk,
  type DiskState,
  type FileStorage,
  type Usage,
} from './storage-model.js';
import { Verdict } from './verdict.js';

const TONES: Readonly<
  Record<DiskState, 'success' | 'danger' | 'neutral' | 'info'>
> = {
  inUse: 'success',
  broken: 'danger',
  ready: 'info',
  unset: 'neutral',
};

/**
 * System settings → Lưu trữ tệp (docs/design/lam-lai-ky-thuat.md, mục 9). Replaces the plugin's page through
 * `routeComponentOverrides` (`@nocobase/app-plugin-file:fileStorage`) and reads the plugin's `GET /api/file/storage`;
 * the check is the plugin's `POST /api/file/disks/{disk}/check`. What the page calls a disk, and whether it is in use,
 * follows the real configuration: a private store (S3 or similar) that is the default shows as the one in use, and a
 * disk that is configured but unused is only "not set up", never a warning.
 */
export default function FileStoragePage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = usePageSearchParams();
  const read = useListData<{ data: FileStorage }>(STORAGE_PATH, {
    keepPreviousData: true,
  });
  // The status page's own measurements (storage probe, free disk space). A viewer who may not read them just sees
  // the screen without those lines; the error is not shown.
  const status = useListData<{ data: SystemStatus }>(SYSTEM_STATUS_PATH, {
    keepPreviousData: true,
  });
  const storage = read.data?.data;
  const selected = storage?.disks.find((d) => d.name === params.get('disk'));
  const select = (name: string | null) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (name) next.set('disk', name);
      else next.delete('disk');
      return next;
    });
  return (
    <SettingsModulePage
      title={t('technical.storage.title')}
      description={t('technical.storage.description')}
      icon={HardDriveIcon}
      layout='form'
      ownPage
    >
      <SettingsError error={read.error} retry={read.reload} />
      {!storage && !read.error ? <Loading /> : null}
      {storage ? (
        <div className='flex flex-col gap-4'>
          <StorageVerdict storage={storage} status={status.data?.data} />
          <Cards storage={storage} status={status.data?.data} />
          <DisksTable
            storage={storage}
            onSelect={(disk) => select(disk.name)}
          />
          <DiskSheet
            disk={selected}
            storage={storage}
            onClose={() => select(null)}
            onChecked={read.reload}
          />
        </div>
      ) : null}
    </SettingsModulePage>
  );
}

function diskName(
  t: (key: string, options?: Record<string, unknown>) => string,
  disk: Disk,
): string {
  return t(`technical.storage.kinds.${kindOf(disk)}`);
}

function StorageVerdict({
  storage,
  status,
}: {
  readonly storage: FileStorage;
  readonly status: SystemStatus | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const main = storage.disks.find((d) => d.name === storage.defaultDisk);
  const verdict = verdictOf(storage, status?.checks);
  return (
    <Verdict
      level={verdict.level}
      title={t(`technical.storage.verdict.${verdict.code}`, {
        ...verdict.params,
        where: main ? diskName(t, main) : '',
      })}
    >
      {t(`technical.storage.verdict.${verdict.code}Hint`, {
        ...verdict.params,
        where: main ? diskName(t, main) : '',
      })}
    </Verdict>
  );
}

function Cards({
  storage,
  status,
}: {
  readonly storage: FileStorage;
  readonly status: SystemStatus | undefined;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const main = storage.disks.find((d) => d.name === storage.defaultDisk);
  const sum = totals(storage.usages);
  const disk = status?.checks.find((c) => c.key === 'disk');
  const showFree = main?.driver === 'fs' && disk?.params;
  return (
    <div className='grid gap-3 sm:grid-cols-3'>
      <Card
        label={t('technical.storage.cards.where')}
        value={main ? diskName(t, main) : t('technical.common.unknown')}
      />
      {showFree ? (
        <Card
          label={t('technical.storage.cards.free')}
          value={t('technical.storage.cards.freeValue', {
            percent: disk.params?.percent,
          })}
          hint={t('technical.storage.cards.freeHint', {
            gigabytes: disk.params?.gigabytes,
          })}
        />
      ) : (
        <Card
          label={t('technical.storage.cards.size')}
          value={bytesText(sum.bytes, i18n.language)}
        />
      )}
      <Card
        label={t('technical.storage.cards.files')}
        value={new Intl.NumberFormat(i18n.language).format(sum.files)}
        hint={showFree ? bytesText(sum.bytes, i18n.language) : undefined}
      />
    </div>
  );
}

function Card({
  label,
  value,
  hint,
}: {
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
}): ReactElement {
  return (
    <div className='rounded-lg border bg-card p-3'>
      <div className='text-sm text-muted-foreground'>{label}</div>
      <div className='text-xl font-semibold'>{value}</div>
      {hint ? (
        <div className='text-sm text-muted-foreground'>{hint}</div>
      ) : null}
    </div>
  );
}

function LastCheck({ disk }: { readonly disk: Disk }): ReactElement {
  const { t, i18n } = useTranslation();
  if (!disk.lastCheck)
    return (
      <span className='text-muted-foreground'>
        {t('technical.storage.notChecked')}
      </span>
    );
  return (
    <span className='flex flex-wrap items-center gap-2'>
      <StatusBadge tone={disk.lastCheck.ok ? 'success' : 'danger'} size='sm'>
        {t(
          disk.lastCheck.ok
            ? 'technical.storage.checkOk'
            : 'technical.storage.checkBad',
        )}
      </StatusBadge>
      <span className='text-muted-foreground'>
        {clockText(disk.lastCheck.checkedAt, i18n.language)}
      </span>
    </span>
  );
}

function DisksTable({
  storage,
  onSelect,
}: {
  readonly storage: FileStorage;
  readonly onSelect: (disk: Disk) => void;
}): ReactElement {
  const { t } = useTranslation();
  const columns: ColumnDef<Disk>[] = [
    {
      id: 'name',
      header: t('technical.storage.place'),
      accessorFn: (d) => diskName(t, d),
      cell: ({ row }) => (
        <CellStack
          primary={diskName(t, row.original)}
          secondary={
            row.original.isDefault
              ? t('technical.storage.isDefault')
              : undefined
          }
        />
      ),
    },
    {
      id: 'state',
      header: t('technical.storage.state'),
      accessorFn: (d) => stateOf(d, storage.usages),
      cell: ({ row }) => {
        const state = stateOf(row.original, storage.usages);
        return (
          <StatusBadge tone={TONES[state]} size='sm'>
            {t(`technical.storage.states.${state}`)}
          </StatusBadge>
        );
      },
    },
    {
      id: 'check',
      header: t('technical.storage.lastCheck'),
      enableSorting: false,
      cell: ({ row }) => <LastCheck disk={row.original} />,
    },
    {
      id: 'used',
      header: t('technical.storage.usedFor'),
      accessorFn: (d) => usagesOf(d, storage.usages).length,
      cell: ({ row }) =>
        t('technical.storage.features', {
          count: usagesOf(row.original, storage.usages).length,
        }),
    },
  ];
  return (
    <DataTable<Disk>
      tableId='settings.fileStorage.disks'
      columns={columns}
      data={storage.disks}
      getRowId={(d) => d.name}
      pagination={false}
      onRowClick={(row) => onSelect(row.original)}
      emptyState={
        <EmptyState
          icon={FilesIcon}
          tone='blue'
          title={t('technical.storage.emptyTitle')}
          description={t('technical.storage.emptyDescription')}
        />
      }
      renderCard={(row) => {
        const d = row.original;
        const state = stateOf(d, storage.usages);
        return (
          <button
            type='button'
            onClick={() => onSelect(d)}
            className='flex w-full flex-col gap-2 rounded-lg border bg-card p-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
          >
            <span className='flex items-center justify-between gap-2'>
              <span className='font-semibold'>{diskName(t, d)}</span>
              <StatusBadge tone={TONES[state]} size='sm'>
                {t(`technical.storage.states.${state}`)}
              </StatusBadge>
            </span>
            <LastCheck disk={d} />
            <span className='text-muted-foreground'>
              {t('technical.storage.features', {
                count: usagesOf(d, storage.usages).length,
              })}
            </span>
          </button>
        );
      }}
    />
  );
}

function DiskSheet({
  disk,
  storage,
  onClose,
  onChecked,
}: {
  readonly disk: Disk | undefined;
  readonly storage: FileStorage;
  readonly onClose: () => void;
  readonly onChecked: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    readonly disk: string;
    readonly check: CheckResult;
  } | null>(null);
  const check = async () => {
    if (!disk) return;
    setBusy(true);
    try {
      const response = await api.request<{ data: CheckResult }>({
        path: checkPath(disk.name),
        method: 'POST',
      });
      setResult({ disk: disk.name, check: response.data });
      onChecked();
    } catch {
      toaster.show({
        type: 'error',
        title: t('technical.storage.checkFailed'),
      });
    } finally {
      setBusy(false);
    }
  };
  const shown =
    result && disk && result.disk === disk.name
      ? result.check
      : (disk?.lastCheck ?? null);
  const usages = disk ? usagesOf(disk, storage.usages) : [];
  const state = disk ? stateOf(disk, storage.usages) : 'unset';
  return (
    <DetailSheet
      open={Boolean(disk)}
      onClose={onClose}
      title={disk ? diskName(t, disk) : ''}
      badge={
        disk ? (
          <StatusBadge tone={TONES[state]} size='sm'>
            {t(`technical.storage.states.${state}`)}
          </StatusBadge>
        ) : null
      }
      description={
        disk ? t(`technical.storage.kindHint.${kindOf(disk)}`) : undefined
      }
      technical={
        disk ? (
          <Facts
            items={
              [
                [t('technical.storage.tech.name'), disk.name],
                [t('technical.storage.tech.driver'), disk.driver],
                [
                  t('technical.storage.tech.where'),
                  disk.location.path ??
                    (disk.location.outsideApp
                      ? t('technical.storage.tech.outside')
                      : '') ??
                    '',
                ],
                [
                  t('technical.storage.tech.bucket'),
                  disk.location.bucket ?? '',
                ],
                [
                  t('technical.storage.tech.region'),
                  disk.location.region ?? '',
                ],
                [
                  t('technical.storage.tech.endpoint'),
                  disk.location.endpointHost ?? '',
                ],
                [t('technical.storage.tech.visibility'), disk.visibility],
                [t('technical.storage.tech.urls'), disk.urls],
                [t('technical.storage.tech.max'), `${disk.maxFileSizeMb} MB`],
                [
                  t('technical.storage.tech.problems'),
                  disk.problems.join(', '),
                ],
              ].filter(([, value]) => value) as [string, string][]
            }
          />
        ) : null
      }
    >
      {disk ? (
        <>
          {state === 'broken' ? (
            <p className='rounded-lg bg-destructive/10 p-3 text-destructive'>
              {t('technical.storage.brokenHint')}
            </p>
          ) : null}
          <section className='flex flex-col gap-2'>
            <h3 className='font-medium'>{t('technical.storage.checkTitle')}</h3>
            <p className='text-muted-foreground'>
              {shown
                ? t('technical.storage.checkedAt', {
                    time: clockText(shown.checkedAt, i18n.language),
                    ago: agoText(shown.checkedAt, i18n.language),
                  })
                : t('technical.storage.neverChecked')}
            </p>
            {shown ? (
              <ul className='flex flex-col gap-1'>
                {shown.steps.map((step) => (
                  <li key={step.step} className='flex items-center gap-2'>
                    {step.status === 'passed' ? (
                      <CheckIcon
                        aria-hidden
                        className='size-4 text-(--status-success)'
                      />
                    ) : (
                      <XIcon aria-hidden className='size-4 text-destructive' />
                    )}
                    {t(`technical.storage.steps.${step.step}`, {
                      defaultValue: step.step,
                    })}
                    {step.reason
                      ? `: ${t(`technical.storage.reasons.${step.reason}`, { defaultValue: step.reason })}`
                      : ''}
                  </li>
                ))}
              </ul>
            ) : null}
            {storage.canCheck ? (
              <PendingButton
                variant='outline'
                busy={busy}
                className='self-start'
                onClick={() => void check()}
              >
                {t('technical.storage.check')}
              </PendingButton>
            ) : null}
            <p className='text-xs text-muted-foreground'>
              {t('technical.storage.checkNote')}
            </p>
          </section>
          <section className='flex flex-col gap-2'>
            <h3 className='font-medium'>{t('technical.storage.usedTitle')}</h3>
            {usages.length ? (
              <ul className='divide-y rounded-lg border'>
                {usages.map((usage) => (
                  <UsageRow key={usage.id} usage={usage} />
                ))}
              </ul>
            ) : (
              <p className='text-muted-foreground'>
                {t('technical.storage.noUsages')}
              </p>
            )}
          </section>
        </>
      ) : null}
    </DetailSheet>
  );
}

function UsageRow({ usage }: { readonly usage: Usage }): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <li className='flex flex-wrap items-center justify-between gap-2 px-3 py-2'>
      <span>
        {t(usage.title.key, {
          ns: usage.title.ns,
          defaultValue: usage.title.defaultValue ?? usage.id,
        })}
      </span>
      <span className='text-muted-foreground'>
        {usage.stats
          ? t('technical.storage.usageStats', {
              count: usage.stats.files,
              size: bytesText(usage.stats.bytes, i18n.language),
            })
          : ''}
      </span>
    </li>
  );
}
