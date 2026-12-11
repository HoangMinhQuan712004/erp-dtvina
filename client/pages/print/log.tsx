import { History } from 'lucide-react';
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';

import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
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
export default function PrintLogPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const labels = useAuditLabels();
  const events = useInfiniteQuery({
    queryKey: ['print-log'],
    initialPageParam: '',
    queryFn: async ({ pageParam, signal }) =>
      await api.request<{ data: AuditEvent[]; meta?: { nextCursor?: string | null } }>({
        path: 'audit/events',
        query: {
          module: 'print',
          pageSize: 50,
          ...(pageParam ? { cursor: pageParam, direction: 'next' } : {}),
        },
        signal,
      }),
    getNextPageParam: (last) => last.meta?.nextCursor ?? undefined,
  });
  const rows = events.data?.pages.flatMap((page) => page.data) ?? [];
  return (
    <SettingsModulePage
      title={t('chungTu.printTitles.log')}
      icon={History}
      description={t('print.admin.logDescription')}
    >
      <SettingsError error={events.error} retry={() => void events.refetch()} />
      {events.isPending ? <Loading /> : null}
      {events.data && rows.length === 0 ? (
        <p className='text-muted-foreground text-sm'>{t('print.admin.log.empty')}</p>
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
      {events.hasNextPage ? (
        <PendingButton
          variant='outline'
          busy={events.isFetchingNextPage}
          className='mt-3 self-start'
          onClick={() => void events.fetchNextPage()}
        >
          {t('print.admin.log.more')}
        </PendingButton>
      ) : null}
    </SettingsModulePage>
  );
}
