import { midSentence } from '#lib/day-text';
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  CheckIcon,
  CloudIcon,
  DatabaseIcon,
  ChartColumnIcon,
  FileIcon,
  FilesIcon,
  GaugeIcon,
  HardDriveIcon,
  RefreshCwIcon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { DataTable } from '#components/data-table';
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
  totals,
  usagesOf,
  verdictOf,
  type CheckResult,
  type Disk,
  type DiskState,
  type FileStorage,
  type Usage,
} from './storage-model.js';
import { StatusLine } from './status-line.js';
import { Tile } from './tile.js';
import { cn } from 'cn';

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
  // What was added in the last seven days (`GET /api/technicalFigures/files`); without it the tiles keep only the totals.
  const figures = useListData<{ data: FileFigures }>(FIGURES_PATH, {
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
          <StorageVerdict
            storage={storage}
            status={status.data?.data}
            onChecked={read.reload}
          />
          <StorageTiles
            storage={storage}
            status={status.data?.data}
            week={figures.data?.data}
          />
          <DisksTable
            storage={storage}
            onSelect={(disk) => select(disk.name)}
          />
          <UsagesTable storage={storage} />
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

const FIGURES_PATH = '/technicalFigures/files';

/** What `GET /api/technicalFigures/files` answers: the files each feature stored in the last `days` days. */
interface FileFigures {
  readonly days: number;
  readonly since: string;
  readonly usages: Readonly<
    Record<string, { readonly files: number; readonly bytes: number } | null>
  >;
}

function usageName(
  t: (key: string, options?: Record<string, unknown>) => string,
  usage: Usage,
): string {
  return t(usage.title.key, {
    ns: usage.title.ns,
    defaultValue: usage.title.defaultValue ?? usage.id,
  });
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
  onChecked,
}: {
  readonly storage: FileStorage;
  readonly status: SystemStatus | undefined;
  readonly onChecked: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const main = storage.disks.find((d) => d.name === storage.defaultDisk);
  const verdict = verdictOf(storage, status?.checks);
  const checkedAt = main?.lastCheck?.checkedAt;
  // "Kiểm tra lại" runs the plugin's own check on the default place (the same call as the one in the place's sheet).
  const check = async () => {
    if (!main) return;
    setBusy(true);
    try {
      await api.request({ path: checkPath(main.name), method: 'POST' });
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
  return (
    <StatusLine
      level={verdict.level}
      actions={
        <>
          {checkedAt ? (
            <span className='self-center text-xs text-muted-foreground'>
              {t('technical.storage.v3.checkedAt', {
                time: clockText(checkedAt, i18n.language),
              })}
            </span>
          ) : null}
          {main && storage.canCheck ? (
            <PendingButton
              busy={busy}
              variant='outline'
              onClick={() => void check()}
            >
              <RefreshCwIcon aria-hidden />
              {t('technical.storage.v3.checkAgain')}
            </PendingButton>
          ) : null}
        </>
      }
    >
      {t(`technical.storage.verdict.${verdict.code}`, {
        ...verdict.params,
        where: main ? diskName(t, main).toLocaleLowerCase() : '',
      })}
    </StatusLine>
  );
}

/** Totals over every feature that stores files, the week's growth, and (server disk only) the room left. */
function StorageTiles({
  storage,
  status,
  week,
}: {
  readonly storage: FileStorage;
  readonly status: SystemStatus | undefined;
  readonly week: FileFigures | undefined;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const sum = totals(storage.usages);
  const added = week
    ? Object.values(week.usages).reduce<{ files: number; bytes: number }>(
        (all, one) => ({
          files: all.files + (one?.files ?? 0),
          bytes: all.bytes + (one?.bytes ?? 0),
        }),
        { files: 0, bytes: 0 },
      )
    : undefined;
  const main = storage.disks.find((d) => d.name === storage.defaultDisk);
  const free = status?.checks.find((c) => c.key === 'disk');
  const freeGb = Number(free?.params?.gigabytes);
  // The room left, at the pace of the last week: only said when the week added something to measure it by.
  const months =
    added && added.bytes > 0 && Number.isFinite(freeGb)
      ? Math.max(
          1,
          Math.round((freeGb * 1024 ** 3) / ((added.bytes / week!.days) * 30)),
        )
      : undefined;
  const showDisk =
    main?.driver === 'fs' && free?.params && Number.isFinite(freeGb);
  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-3 sm:grid-cols-2',
        showDisk ? 'xl:grid-cols-3' : 'xl:grid-cols-2',
      )}
    >
      <Tile
        icon={FileIcon}
        tone='blue'
        label={t('technical.storage.v3.tiles.files')}
        value={sum.files.toLocaleString(i18n.language)}
        hint={
          added
            ? t('technical.storage.v3.tiles.filesWeek', {
                count: added.files,
                days: week!.days,
              })
            : undefined
        }
      />
      <Tile
        icon={HardDriveIcon}
        tone='violet'
        label={t('technical.storage.v3.tiles.size')}
        value={bytesText(sum.bytes, i18n.language)}
        hint={
          added
            ? t('technical.storage.v3.tiles.sizeWeek', {
                size: bytesText(added.bytes, i18n.language),
                days: week!.days,
              })
            : undefined
        }
      />
      {showDisk ? (
        <Tile
          icon={GaugeIcon}
          tone='green'
          label={t('technical.storage.v3.tiles.free')}
          value={`${freeGb.toLocaleString(i18n.language)} GB`}
          hint={
            months
              ? t('technical.storage.v3.tiles.freeMonths', { count: months })
              : t('technical.storage.v3.tiles.freePercent', {
                  percent: free.params?.percent,
                })
          }
        />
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
function PlaceCell({ disk }: { readonly disk: Disk }): ReactElement {
  const { t } = useTranslation();
  const look = KIND_LOOK[kindOf(disk)];
  return (
    <span className='flex min-w-0 items-center gap-3'>
      <IconTile icon={look.icon} tone={look.tone} size={24} />
      <span className='min-w-0'>
        <span className='flex flex-wrap items-center gap-2 font-medium'>
          {diskName(t, disk)}
          {disk.isDefault ? (
            <StatusBadge dot={false} tone='info' size='sm'>
              {t('technical.storage.defaultBadge')}
            </StatusBadge>
          ) : null}
        </span>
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
      cell: ({ row }) => <PlaceCell disk={row.original} />,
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
      meta: { align: 'end' },
      cell: ({ row }) => {
        const sum = sumOf(row.original);
        return t('technical.storage.usageStats', {
          count: sum.files,
          size: bytesText(sum.bytes, i18n.language),
        });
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
      meta: { wrap: true, minWidth: 200 },
      cell: ({ row }) =>
        usagesOf(row.original, storage.usages).length ? (
          <span className='break-words whitespace-normal'>
            {usagesOf(row.original, storage.usages)
              .map((usage) => usageName(t, usage))
              .join(', ')}
          </span>
        ) : (
          <span className='text-muted-foreground'>
            {t('technical.storage.v3.none')}
          </span>
        ),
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
              <PlaceCell disk={d} />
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

const BAR_FILLS = [
  'bg-chart-1',
  'bg-chart-2',
  'bg-chart-3',
  'bg-chart-4',
  'bg-chart-5',
] as const;
const BAR_TONES: readonly Tone[] = ['blue', 'teal', 'green', 'violet', 'amber'];

/** "Cái gì chiếm chỗ": what each feature keeps, biggest first, with its share of all the bytes as one bar. */
function UsagesTable({
  storage,
}: {
  readonly storage: FileStorage;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const rows = [...storage.usages].sort(
    (a, b) => (b.stats?.bytes ?? 0) - (a.stats?.bytes ?? 0),
  );
  const all = totals(storage.usages).bytes;
  const columns: ColumnDef<Usage>[] = [
    {
      id: 'owner',
      header: t('technical.storage.v3.owner'),
      accessorFn: (u) => usageName(t, u),
      meta: { wrap: true, minWidth: 220 },
      cell: ({ row }) => (
        <span className='flex min-w-0 items-center gap-3 font-medium'>
          <IconTile
            icon={FileIcon}
            tone={BAR_TONES[rows.indexOf(row.original) % BAR_TONES.length]}
            size={24}
          />
          {usageName(t, row.original)}
        </span>
      ),
    },
    {
      id: 'files',
      header: t('technical.storage.v3.files'),
      accessorFn: (u) => u.stats?.files ?? 0,
      meta: { align: 'end' },
      cell: ({ row }) =>
        row.original.stats
          ? row.original.stats.files.toLocaleString(i18n.language)
          : '',
    },
    {
      id: 'bytes',
      header: t('technical.storage.v3.size'),
      accessorFn: (u) => u.stats?.bytes ?? 0,
      meta: { align: 'end' },
      cell: ({ row }) =>
        row.original.stats
          ? bytesText(row.original.stats.bytes, i18n.language)
          : '',
    },
    {
      id: 'share',
      header: t('technical.storage.v3.share'),
      enableSorting: false,
      meta: { wrap: true, minWidth: 160 },
      cell: ({ row }) => {
        const percent = all
          ? Math.round(((row.original.stats?.bytes ?? 0) / all) * 100)
          : 0;
        return (
          <span
            role='img'
            aria-label={t('technical.storage.v3.shareLabel', { percent })}
            className='flex h-2 w-full min-w-24 overflow-hidden rounded-full bg-muted'
          >
            {/* The table treats a cell with no text as an empty column and shrinks it to its heading. */}
            <span className='sr-only'>{percent}%</span>
            <span
              className={cn(
                'h-full rounded-full',
                BAR_FILLS[rows.indexOf(row.original) % BAR_FILLS.length],
              )}
              style={{ width: `${Math.max(percent, percent ? 1 : 0)}%` }}
            />
          </span>
        );
      },
    },
  ];
  if (!rows.length) return null;
  return (
    <section className='flex flex-col gap-3'>
      <h2 className='flex items-center gap-3 text-sm font-semibold'>
        <IconTile icon={ChartColumnIcon} tone='teal' size={32} />
        {t('technical.storage.v3.takesSpace')}
      </h2>
      <DataTable<Usage>
        tableId='settings.fileStorage.usages'
        columns={columns}
        data={rows}
        getRowId={(u) => u.id}
        pagination={false}
        actionsColumnId={null}
        renderCard={(row) => {
          const u = row.original;
          return (
            <div className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm'>
              <span className='flex items-center justify-between gap-2 font-medium'>
                {usageName(t, u)}
                <span className='text-muted-foreground tabular-nums'>
                  {u.stats ? bytesText(u.stats.bytes, i18n.language) : ''}
                </span>
              </span>
              <span className='text-muted-foreground'>
                {u.stats
                  ? t('technical.storage.usageStats', {
                      count: u.stats.files,
                      size: bytesText(u.stats.bytes, i18n.language),
                    })
                  : ''}
              </span>
            </div>
          );
        }}
      />
    </section>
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
                ago: midSentence(agoText(shown.checkedAt, i18n.language)),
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
