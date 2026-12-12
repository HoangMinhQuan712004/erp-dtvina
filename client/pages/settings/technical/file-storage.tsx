import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  CheckIcon,
  CloudIcon,
  DatabaseIcon,
  FilesIcon,
  HardDriveIcon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { CellStack, DataTable } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';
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
import { DetailSheet, Facts, Section } from './detail-sheet.js';
import { agoText, bytesText, clockText } from './format.js';
import {
  checkPath,
  kindOf,
  STORAGE_PATH,
  stateOf,
  usagesOf,
  verdictOf,
  type CheckResult,
  type Disk,
  type DiskState,
  type FileStorage,
  type Usage,
} from './storage-model.js';
import { StatusLine } from './status-line.js';

const TONES: Readonly<
  Record<DiskState, 'success' | 'danger' | 'neutral' | 'info'>
> = {
  inUse: 'success',
  broken: 'danger',
  ready: 'info',
  unset: 'neutral',
};

/** One icon and one hue per kind of storage, so the rows are told apart at a glance. */
const KIND_LOOK: Readonly<
  Record<ReturnType<typeof kindOf>, { icon: LucideIcon; tone: Tone }>
> = {
  server: { icon: HardDriveIcon, tone: 'blue' },
  private: { icon: CloudIcon, tone: 'violet' },
  other: { icon: DatabaseIcon, tone: 'teal' },
};

/**
 * System settings → Lưu trữ tệp (docs/design/vong-2-tinh-trang-ky-thuat.md). Replaces the plugin's page through
 * `routeComponentOverrides` (`@nocobase/app-plugin-file:fileStorage`) and reads the plugin's `GET /api/file/storage`;
 * the check is the plugin's `POST /api/file/disks/{disk}/check`. One line of status, then the table of places: that is
 * the whole page (the three number cards said the same as the line and the table). What the page calls a place, and
 * whether it is in use, follows the real configuration: a private store (S3 or similar) that is the default shows as the
 * one in use, and one that is configured but unused is only "not set up", never a warning.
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
      icon={HardDriveIcon}
      ownPage
    >
      <SettingsError error={read.error} retry={read.reload} />
      {!storage && !read.error ? <Loading /> : null}
      {storage ? (
        <div className='flex flex-col gap-4'>
          <StorageVerdict storage={storage} status={status.data?.data} />
          <DisksTable
            storage={storage}
            status={status.data?.data}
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
    <StatusLine level={verdict.level}>
      {t(`technical.storage.verdict.${verdict.code}`, {
        ...verdict.params,
        where: main ? diskName(t, main).toLocaleLowerCase() : '',
      })}
    </StatusLine>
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
      <StatusBadge
        dot={false}
        tone={disk.lastCheck.ok ? 'success' : 'danger'}
        size='sm'
      >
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

/** The name of a place with its icon, and the free room of the server disk right under it (the only place it is true of). */
function PlaceCell({
  disk,
  status,
}: {
  readonly disk: Disk;
  readonly status: SystemStatus | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const look = KIND_LOOK[kindOf(disk)];
  const free = status?.checks.find((c) => c.key === 'disk');
  return (
    <span className='flex min-w-0 items-center gap-3'>
      <IconTile icon={look.icon} tone={look.tone} size={32} />
      <span className='min-w-0'>
        <span className='flex flex-wrap items-center gap-2 font-medium'>
          {diskName(t, disk)}
          {disk.isDefault ? (
            <StatusBadge dot={false} tone='info' size='sm'>
              {t('technical.storage.defaultBadge')}
            </StatusBadge>
          ) : null}
        </span>
        {disk.driver === 'fs' && free?.params ? (
          <span className='block text-xs text-muted-foreground'>
            {t('technical.storage.free', {
              percent: free.params.percent,
              gigabytes: free.params.gigabytes,
            })}
          </span>
        ) : null}
      </span>
    </span>
  );
}

function DisksTable({
  storage,
  status,
  onSelect,
}: {
  readonly storage: FileStorage;
  readonly status: SystemStatus | undefined;
  readonly onSelect: (disk: Disk) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const sumOf = (disk: Disk) => {
    const own = usagesOf(disk, storage.usages);
    return {
      files: own.reduce((sum, u) => sum + (u.stats?.files ?? 0), 0),
      bytes: own.reduce((sum, u) => sum + (u.stats?.bytes ?? 0), 0),
    };
  };
  const columns: ColumnDef<Disk>[] = [
    {
      id: 'name',
      header: t('technical.storage.place'),
      accessorFn: (d) => diskName(t, d),
      cell: ({ row }) => <PlaceCell disk={row.original} status={status} />,
    },
    {
      id: 'state',
      header: t('technical.storage.state'),
      accessorFn: (d) => stateOf(d, storage.usages),
      cell: ({ row }) => {
        const state = stateOf(row.original, storage.usages);
        return (
          <StatusBadge dot={false} tone={TONES[state]} size='sm'>
            {t(`technical.storage.states.${state}`)}
          </StatusBadge>
        );
      },
    },
    {
      id: 'stored',
      header: t('technical.storage.stored'),
      accessorFn: (d) => sumOf(d).bytes,
      cell: ({ row }) => {
        const sum = sumOf(row.original);
        return (
          <CellStack
            primary={t('technical.storage.storedFiles', { count: sum.files })}
            secondary={bytesText(sum.bytes, i18n.language)}
          />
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
            <span className='flex items-start justify-between gap-2'>
              <PlaceCell disk={d} status={status} />
              <StatusBadge dot={false} tone={TONES[state]} size='sm'>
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
  const place =
    disk?.location.path ??
    (disk?.location.bucket
      ? [disk.location.bucket, disk.location.endpointHost]
          .filter(Boolean)
          .join(' @ ')
      : disk?.location.outsideApp
        ? t('technical.storage.tech.outside')
        : '');
  return (
    <DetailSheet
      open={Boolean(disk)}
      onClose={onClose}
      title={disk ? diskName(t, disk) : ''}
      badge={
        disk ? (
          <StatusBadge dot={false} tone={TONES[state]} size='sm'>
            {t(`technical.storage.states.${state}`)}
          </StatusBadge>
        ) : null
      }
      actions={
        disk && storage.canCheck ? (
          <PendingButton busy={busy} onClick={() => void check()}>
            {t('technical.storage.check')}
          </PendingButton>
        ) : null
      }
    >
      {disk ? (
        <>
          {shown ? (
            <Section
              title={t('technical.storage.checkedAt', {
                time: clockText(shown.checkedAt, i18n.language),
                ago: agoText(shown.checkedAt, i18n.language),
              })}
            >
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
            </Section>
          ) : null}
          <Section title={t('technical.storage.usedTitle')}>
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
          </Section>
          <Section title={t('technical.storage.infoTitle')}>
            <Facts
              items={
                [
                  [
                    t('technical.storage.tech.type'),
                    t(`technical.storage.kinds.${kindOf(disk)}`),
                  ],
                  [t('technical.storage.tech.where'), place],
                  [
                    t('technical.storage.tech.region'),
                    disk.location.region ?? '',
                  ],
                  [
                    t('technical.storage.tech.access'),
                    t(`technical.storage.access.${disk.visibility}`, {
                      defaultValue: '',
                    }),
                  ],
                  [
                    t('technical.storage.tech.links'),
                    t(`technical.storage.links.${disk.urls}`, {
                      defaultValue: '',
                    }),
                  ],
                  [t('technical.storage.tech.max'), `${disk.maxFileSizeMb} MB`],
                  [
                    t('technical.storage.tech.problems'),
                    disk.problems
                      .map((problem) =>
                        t(`technical.storage.tech.${problem}`, {
                          defaultValue: problem,
                        }),
                      )
                      .join(', '),
                  ],
                ].filter(([, value]) => value) as [string, string][]
              }
            />
          </Section>
        </>
      ) : null}
    </DetailSheet>
  );
}

function UsageRow({ usage }: { readonly usage: Usage }): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <li className='flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2'>
      <span className='min-w-0'>
        {t(usage.title.key, {
          ns: usage.title.ns,
          defaultValue: usage.title.defaultValue ?? usage.id,
        })}
      </span>
      <span className='whitespace-nowrap text-muted-foreground'>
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
