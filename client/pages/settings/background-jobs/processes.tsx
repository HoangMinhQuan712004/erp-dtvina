import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { ServerIcon, type LucideIcon } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';

import { DataTable } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';
import { ToneChipList } from '#components/tone-chip';

import {
  durationText,
  processesOf,
  type JobsProcess,
  type JobsQueue,
} from './model.js';

function SectionTitle({
  icon,
  tone,
  title,
  count,
}: {
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly title: string;
  readonly count: number;
}): ReactElement {
  const { i18n } = useTranslation();
  return (
    <h2 className='flex items-center gap-2 text-16 font-semibold'>
      <IconTile icon={icon} tone={tone} size={24} />
      <span>{title}</span>
      <span className='text-sm font-normal text-muted-foreground tabular-nums'>
        {new Intl.NumberFormat(i18n.language).format(count)}
      </span>
    </h2>
  );
}

export function WorkersSection({
  queues,
}: {
  readonly queues: readonly JobsQueue[];
}): ReactElement {
  const { t, i18n } = useTranslation();
  const rows = useMemo(() => processesOf(queues), [queues]);
  const chips = (row: JobsProcess, max: number) => (
    <ToneChipList
      label={t('backgroundJobs.workers.queues')}
      max={max}
      items={row.scopes.map((scope) => ({
        key: scope,
        label: scope,
        tone: 'slate',
      }))}
    />
  );
  const columns: ColumnDef<JobsProcess>[] = [
    {
      id: 'process',
      header: t('backgroundJobs.workers.process'),
      accessorFn: (row) => row.process,
      cell: ({ row }) => (
        <span className='font-mono text-xs break-all'>
          {row.original.process}
        </span>
      ),
    },
    {
      id: 'queues',
      header: t('backgroundJobs.workers.queues'),
      accessorFn: (row) => row.scopes.length,
      cell: ({ row }) => chips(row.original, 2),
    },
    {
      id: 'connected',
      header: t('backgroundJobs.workers.connected'),
      accessorFn: (row) => row.ageSeconds,
      cell: ({ row }) => durationText(row.original.ageSeconds, i18n.language),
    },
    {
      id: 'idle',
      header: t('backgroundJobs.workers.idle'),
      accessorFn: (row) => row.idleSeconds,
      cell: ({ row }) => durationText(row.original.idleSeconds, i18n.language),
    },
  ];
  return (
    <section className='flex flex-col gap-3' aria-labelledby='jobs-workers'>
      <div id='jobs-workers'>
        <SectionTitle
          icon={ServerIcon}
          tone='violet'
          title={t('backgroundJobs.workers.title')}
          count={rows.length}
        />
      </div>
      <DataTable<JobsProcess>
        tableId='settings.backgroundJobs.workers'
        columns={columns}
        data={rows}
        getRowId={(row) => row.process}
        pagination={false}
        actionsColumnId={null}
        emptyState={
          <EmptyState
            icon={ServerIcon}
            tone='violet'
            title={t('backgroundJobs.workers.emptyTitle')}
            description={t('backgroundJobs.workers.emptyDescription')}
          />
        }
        renderCard={(row) => (
          <div className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm'>
            <span className='font-mono text-xs font-semibold break-all'>
              {row.original.process}
            </span>
            {chips(row.original, 3)}
            <dl className='grid grid-cols-2 gap-x-3 gap-y-1'>
              <div className='flex flex-col'>
                <dt className='text-xs text-muted-foreground'>
                  {t('backgroundJobs.workers.connected')}
                </dt>
                <dd>{durationText(row.original.ageSeconds, i18n.language)}</dd>
              </div>
              <div className='flex flex-col'>
                <dt className='text-xs text-muted-foreground'>
                  {t('backgroundJobs.workers.idle')}
                </dt>
                <dd>{durationText(row.original.idleSeconds, i18n.language)}</dd>
              </div>
            </dl>
          </div>
        )}
      />
    </section>
  );
}
