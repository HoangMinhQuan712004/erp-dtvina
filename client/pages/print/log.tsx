import { History, Search } from 'lucide-react';
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactElement } from 'react';

import { Loading } from '#components/loading';
import { Button } from '#components/ui/button';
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
    <SettingsModulePage
      title={t('chungTu.printTitles.log')}
      icon={History}
      description={t('print.admin.logDescription')}
    >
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
        {['', ...ACTION_CHIPS.map((item) => item.key)].map((key) => (
          <Button
            key={key || 'all'}
            type='button'
            size='sm'
            variant={chip === key ? 'default' : 'outline'}
            aria-pressed={chip === key}
            className='pointer-coarse:min-h-11'
            onClick={() => {
              setChip(key);
              setCursors(['']);
            }}
          >
            {t(`print.admin.log.chips.${key || 'all'}`)}
          </Button>
        ))}
      </div>
      <SettingsError error={events.error} retry={() => void events.refetch()} />
      {events.isPending ? <Loading /> : null}
      {events.data && rows.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          {t('print.admin.log.empty')}
        </p>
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
                  <TableCell>{labels.action(event.action)}</TableCell>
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
