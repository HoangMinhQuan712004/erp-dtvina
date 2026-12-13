import {
  History,
  PencilIcon,
  PrinterIcon,
  StarIcon,
  Trash2Icon,
  UploadIcon,
  type LucideIcon,
} from 'lucide-react';
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import {
  DataTable,
  DataTableColumnHeader,
  DataTableSearch,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { useAuditLabels } from '../settings/audit/labels.js';
import type { AuditEvent } from '../settings/audit/model.js';
import { SettingsModulePage } from '../settings/settings-module-page.js';
import { SettingsError } from '../settings/shared.js';

/**
 * System settings > Mau in > Nhat ky: what was changed in this module (templates uploaded, made default, turned on or
 * off, deleted, the letterhead lines) and every report print, newest first, fifty at a time. A print of a record is in that
 * record's own Nhat ky. Needs the audit trail's read right, like every Nhat ky.
 */
/** The things done in this module a person may filter by: the chip, and the audit actions behind it. */
const ACTION_CHIPS = [
  { key: 'upload', actions: ['print.templateUpload'] },
  {
    key: 'update',
    actions: ['print.templateUpdate', 'print.templateRevision'],
  },
  { key: 'delete', actions: ['print.templateDelete'] },
  { key: 'default', actions: ['print.templateDefault'] },
  { key: 'render', actions: ['print.render'] },
] as const;

const PAGE_SIZE = 20;

/** The icon and colour of what was done, so a column of actions reads at a glance. */
const ACTION_LOOK: Record<string, { icon: LucideIcon; tone: Tone }> = {
  'print.templateUpload': { icon: UploadIcon, tone: 'blue' },
  'print.templateUpdate': { icon: PencilIcon, tone: 'amber' },
  'print.templateRevision': { icon: PencilIcon, tone: 'amber' },
  'print.templateDelete': { icon: Trash2Icon, tone: 'rose' },
  'print.templateDefault': { icon: StarIcon, tone: 'violet' },
  'print.render': { icon: PrinterIcon, tone: 'green' },
};

export default function PrintLogPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const labels = useAuditLabels();
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [chip, setChip] = useState<string>('');
  // The cursors of the pages already turned to: the last is the page on the screen ('' is the first).
  const [cursors, setCursors] = useState<readonly string[]>(['']);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(typed.trim());
      setCursors(['']);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [typed]);
  const cursor = cursors.at(-1) ?? '';
  const actions = ACTION_CHIPS.find((item) => item.key === chip)?.actions;
  const events = useQuery({
    queryKey: ['print-log', q, chip, cursor],
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) =>
      await api.request<{
        data: AuditEvent[];
        meta?: { nextCursor?: string | null };
      }>({
        path: 'audit/events',
        query: {
          module: 'print',
          pageSize: PAGE_SIZE,
          ...(q ? { q } : {}),
          ...(actions ? { actions: actions.join(',') } : {}),
          ...(cursor ? { cursor, direction: 'next' } : {}),
        },
        signal,
      }),
  });
  const rows = useMemo(() => events.data?.data ?? [], [events.data]);
  const next = events.data?.meta?.nextCursor ?? undefined;
  const columns = useMemo<ColumnDef<AuditEvent>[]>(
    () => [
      {
        id: 'time',
        accessorFn: (event) => event.occurredAt,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('print.admin.log.time')}
          />
        ),
        meta: {
          label: t('print.admin.log.time'),
          plain: true,
          fitWidth: 150,
          minWidth: 150,
        },
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <span className='whitespace-nowrap tabular-nums'>
            {labels.time(row.original.occurredAt)}
          </span>
        ),
      },
      {
        id: 'actor',
        accessorFn: (event) => labels.actor(event),
        header: t('print.admin.log.actor'),
        meta: { label: t('print.admin.log.actor'), wrap: true, minWidth: 140 },
        enableSorting: false,
        cell: ({ row }) => (
          <span className='whitespace-normal wrap-anywhere'>
            {labels.actor(row.original)}
          </span>
        ),
      },
      {
        id: 'action',
        accessorFn: (event) => labels.action(event.action),
        header: t('print.admin.log.action'),
        meta: {
          label: t('print.admin.log.action'),
          fitWidth: 200,
          minWidth: 180,
        },
        enableSorting: false,
        cell: ({ row }) => {
          const look = ACTION_LOOK[row.original.action];
          return (
            <span className='flex items-center gap-2'>
              {look ? (
                <IconTile icon={look.icon} tone={look.tone} size={24} />
              ) : null}
              {labels.action(row.original.action)}
            </span>
          );
        },
      },
      {
        id: 'object',
        accessorFn: (event) => event.objectLabel ?? '',
        header: t('print.admin.log.object'),
        meta: { label: t('print.admin.log.object'), wrap: true, minWidth: 180 },
        enableSorting: false,
        cell: ({ row }) => (
          <span className='whitespace-normal wrap-anywhere'>
            {row.original.objectLabel ?? ''}
          </span>
        ),
      },
    ],
    [t, labels],
  );
  return (
    <SettingsModulePage title={t('chungTu.printTitles.log')} icon={History}>
      <SettingsError error={events.error} retry={() => void events.refetch()} />
      <DataTable<AuditEvent>
        tableId='print.log'
        columns={columns}
        data={rows}
        getRowId={(event) => event.id}
        pagination={false}
        loading={events.isPending}
        data-testid='print-log-table'
        search={
          <div className='w-full sm:w-72'>
            <DataTableSearch
              value={typed}
              onSearch={setTyped}
              label={t('print.admin.log.search')}
              placeholder={t('print.admin.log.search')}
            />
          </div>
        }
        toolbar={() => (
          <Select
            items={['', ...ACTION_CHIPS.map((item) => item.key)].map((key) => ({
              value: key || 'all',
              label: t(`print.admin.log.chips.${key || 'all'}`),
            }))}
            value={chip || 'all'}
            onValueChange={(value) => {
              setChip(value === 'all' ? '' : String(value));
              setCursors(['']);
            }}
          >
            <SelectTrigger
              className='w-48'
              aria-label={t('print.admin.log.action')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {['', ...ACTION_CHIPS.map((item) => item.key)].map((key) => (
                <SelectItem key={key || 'all'} value={key || 'all'}>
                  {t(`print.admin.log.chips.${key || 'all'}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        emptyState={
          <EmptyState
            icon={History}
            tone='slate'
            title={t('print.admin.log.empty')}
          />
        }
        renderCard={(row) => (
          <div className='bg-card flex min-h-11 flex-col gap-1 rounded-lg border px-3 py-2 text-[13px]'>
            <span className='flex items-center justify-between gap-2'>
              <span className='font-medium wrap-anywhere'>
                {labels.action(row.original.action)}
              </span>
              <span className='text-muted-foreground tabular-nums'>
                {labels.time(row.original.occurredAt)}
              </span>
            </span>
            <span className='text-muted-foreground wrap-anywhere'>
              {labels.actor(row.original)}
              {row.original.objectLabel ? `: ${row.original.objectLabel}` : ''}
            </span>
          </div>
        )}
      />
      {cursors.length > 1 || next ? (
        <div className='mt-3 flex items-center gap-2'>
          <Button
            type='button'
            variant='outline'
            className='pointer-coarse:min-h-11'
            disabled={cursors.length < 2}
            onClick={() => setCursors((old) => old.slice(0, -1))}
          >
            {t('print.admin.log.previous')}
          </Button>
          <span className='text-muted-foreground text-sm tabular-nums'>
            {t('print.admin.log.page', { page: cursors.length })}
          </span>
          <Button
            type='button'
            variant='outline'
            className='pointer-coarse:min-h-11'
            disabled={!next}
            onClick={() => next && setCursors((old) => [...old, next])}
          >
            {t('print.admin.log.next')}
          </Button>
        </div>
      ) : null}
    </SettingsModulePage>
  );
}
