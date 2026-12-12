import {
  History,
  PencilIcon,
  PrinterIcon,
  Search,
  StarIcon,
  Trash2Icon,
  UploadIcon,
  type LucideIcon,
} from 'lucide-react';
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactElement } from 'react';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';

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
  const rows = events.data?.data ?? [];
  const next = events.data?.meta?.nextCursor ?? undefined;
  return (
    <SettingsModulePage title={t('chungTu.printTitles.log')} icon={History}>
      <div className='mb-3 flex flex-wrap items-center gap-2'>
        <InputGroup className='w-full sm:w-72'>
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={t('print.admin.log.search')}
            aria-label={t('print.admin.log.search')}
          />
        </InputGroup>
        <Select
          items={['', ...ACTION_CHIPS.map((item) => item.key)].map((key) => ({
            value: key || 'all',
            label: t(`print.admin.log.chips.${key || 'all'}`),
          }))}
          value={chip || 'all'}
          onValueChange={(next) => {
            setChip(next === 'all' ? '' : String(next));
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
      </div>
      <SettingsError error={events.error} retry={() => void events.refetch()} />
      {events.isPending ? <Loading /> : null}
      {events.data && rows.length === 0 ? (
        <EmptyState
          icon={History}
          tone='slate'
          title={t('print.admin.log.empty')}
        />
      ) : null}
      {rows.length ? (
        <div className='border-border overflow-x-auto rounded-lg border'>
          <Table className='[&_td]:border-border [&_th]:border-border [&_td]:border-r [&_th]:border-r [&_td:last-child]:border-r-0 [&_th:last-child]:border-r-0'>
            <TableHeader>
              <TableRow>
                <TableHead>{t('print.admin.log.time')}</TableHead>
                <TableHead>{t('print.admin.log.actor')}</TableHead>
                <TableHead>{t('print.admin.log.action')}</TableHead>
                <TableHead>{t('print.admin.log.object')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((event) => (
                <TableRow key={event.id}>
                  <TableCell className='whitespace-nowrap tabular-nums'>
                    {labels.time(event.occurredAt)}
                  </TableCell>
                  <TableCell>{labels.actor(event)}</TableCell>
                  <TableCell>
                    <span className='flex items-center gap-2'>
                      {ACTION_LOOK[event.action] ? (
                        <IconTile
                          icon={ACTION_LOOK[event.action].icon}
                          tone={ACTION_LOOK[event.action].tone}
                          size={24}
                        />
                      ) : null}
                      {labels.action(event.action)}
                    </span>
                  </TableCell>
                  <TableCell>{event.objectLabel ?? ''}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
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
